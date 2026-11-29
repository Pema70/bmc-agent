import {
  convertToModelMessages,
  hasToolCall,
  isStepCount,
  safeValidateUIMessages,
  streamText,
  toUIMessageStream,
  type UIMessageStreamOutcome,
} from "ai";
import type { ChatTurn, ChatTurnResult, RunChatTurnResult } from "@/lib/ai/chat-agent";
import { loadMultiLimits } from "@/lib/ai/config";
import { classifyLlmError, toUserFacingError } from "@/lib/ai/errors";
import { logLlmCall, type TokenUsage } from "@/lib/ai/log";
import { buildRecentMessages, createConsultBlockAgentsTool } from "@/lib/ai/multi/consult-block-agents";
import { ORCHESTRATOR_PROMPT_VERSION, buildOrchestratorPrompt } from "@/lib/ai/multi/prompts/orchestrator";
import { createAnalyzeImpactTool } from "@/lib/ai/tools/analyze-impact";
import { askClarificationTool } from "@/lib/ai/tools/ask-clarification";
import { createEvaluateBmcTool } from "@/lib/ai/tools/evaluate-bmc";
import { createHeavyToolGate } from "@/lib/ai/tools/heavy-gate";
import {
  TRUNCATION_ERROR_CODE,
  TRUNCATION_NOTICE,
  dropIncompleteToolParts,
  withTruncationNotice,
} from "@/lib/ai/truncation";
import { saveChatMessage } from "@/lib/db/chat";
import { chatValidationTools, type ChatUIMessage } from "@/lib/schemas/chat";

const MAX_RETRIES = 2;

/**
 * Tura czatu w trybie `multi` (krok 11): orkiestrator rozmawia z użytkownikiem i woła agentów blokowych narzędziem
 * `consult_block_agents`; propozycje powstają w kodzie narzędzia (`Proposal` PENDING), więc stan BMC zmienia dopiero
 * użytkownik. Szkielet strumienia, zapis odpowiedzi i obsługa błędów są kopią `runChatTurn` (decyzja D2: `chat-agent.ts`
 * bez zmian); różnice to prompt `orch-v1`, zestaw narzędzi i wiersz logu `multi_orchestrator`. Przerwanie tury: agenci
 * przerywają się od razu, żadne propozycje nie są zapisywane, a odpowiedź nie jest zapisywana (log `ABORTED`).
 */
export async function runMultiTurn(turn: ChatTurn, options: { signal?: AbortSignal } = {}): Promise<RunChatTurnResult> {
  const { projectId, userId, resolved, assistantId, startedAt } = turn;
  const multi = loadMultiLimits();

  // Jeden licznik na turę dla narzędzi wołających model (evaluate_bmc, analyze_impact), jak w wersji 1.
  const gate = createHeavyToolGate();
  const tools = {
    ask_clarification: askClarificationTool,
    consult_block_agents: createConsultBlockAgentsTool({
      projectId,
      userId,
      variantId: turn.variant.id,
      version: turn.variant.version,
      maxPending: turn.limits.maxPendingProposals,
      maxParallel: multi.maxParallel,
      resolved,
      project: turn.project,
      state: turn.variant.state,
      attachments: turn.attachmentList,
      recentMessages: buildRecentMessages(turn.messages),
      limits: {
        maxOutputTokens: turn.limits.maxOutputTokens,
        reasoning: turn.limits.reasoning,
        maxProposalsPerAgent: multi.maxProposalsPerAgent,
      },
      abortSignal: options.signal,
    }),
    evaluate_bmc: createEvaluateBmcTool({ projectId, variantId: turn.variant.id, userId, gate }),
    analyze_impact: createAnalyzeImpactTool({ projectId, variantId: turn.variant.id, userId, gate }),
  };

  const result = streamText({
    model: resolved.model,
    system: buildOrchestratorPrompt(turn.project, turn.variant.state, turn.attachmentList),
    messages: await convertToModelMessages(turn.messages, { tools }),
    tools,
    stopWhen: [isStepCount(turn.limits.maxSteps), hasToolCall("ask_clarification")],
    maxOutputTokens: turn.limits.maxOutputTokens,
    maxRetries: MAX_RETRIES,
    abortSignal: options.signal,
    // Tylko gdy ustawione (LLM_REASONING): bez ustawienia pola nie ma w opcjach.
    ...(turn.limits.reasoning ? { reasoning: turn.limits.reasoning } : {}),
  });

  let settle: (value: ChatTurnResult) => void = () => {};
  const finished = new Promise<ChatTurnResult>((resolve) => {
    settle = resolve;
  });
  let endStarted = false;

  async function readUsage(): Promise<{ usage?: TokenUsage; stepCount?: number }> {
    try {
      const [usage, steps] = await Promise.all([result.usage, result.steps]);
      return {
        usage: {
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          reasoningTokens: usage.outputTokenDetails?.reasoningTokens,
        },
        stepCount: steps.length,
      };
    } catch {
      return {};
    }
  }

  // Zapis odpowiedzi (po walidacji) i log wywołania orkiestratora (agenci blokowi mają własne wiersze).
  async function onEnd(outcome: UIMessageStreamOutcome, responseMessage: ChatUIMessage): Promise<ChatTurnResult> {
    const base = {
      projectId,
      userId,
      operation: "multi_orchestrator",
      provider: resolved.provider,
      modelId: resolved.modelId,
      promptVersion: ORCHESTRATOR_PROMPT_VERSION,
      durationMs: Date.now() - startedAt,
    };
    const usage = await readUsage();

    if (outcome.status === "failed") {
      const classified = classifyLlmError(outcome.error);
      await logLlmCall({ ...base, ...usage, status: classified.status, errorCode: classified.errorCode });
      return { status: "failed", errorCode: classified.errorCode };
    }
    if (outcome.status !== "completed") {
      await logLlmCall({ ...base, ...usage, status: "ERROR", errorCode: "ABORTED" });
      return { status: "aborted" };
    }

    // Tura ucięta limitem długości: odpowiedź (ze znacznikiem) i tak zapisujemy, żeby wiadomość użytkownika nie została
    // bez odpowiedzi. Nieukończone wywołania narzędzi nie trafiają do historii.
    const truncated = truncation.wasTruncated();
    let parts = truncated ? dropIncompleteToolParts(responseMessage.parts) : responseMessage.parts;
    const validated = await safeValidateUIMessages<ChatUIMessage>({
      messages: [{ ...responseMessage, parts }],
      tools: chatValidationTools,
    });
    if (!validated.success) {
      if (!truncated) {
        console.error("[multi] Odpowiedź orkiestratora niezgodna ze schematem, nie zapisano.");
        await logLlmCall({ ...base, ...usage, status: "SCHEMA_ERROR", errorCode: "INVALID_RESPONSE" });
        return { status: "invalid_response" };
      }
      console.error("[multi] Ucięta odpowiedź niezgodna ze schematem, zapisano sam znacznik.");
      parts = [{ type: "text", text: TRUNCATION_NOTICE }];
    }

    try {
      await saveChatMessage({ id: assistantId, projectId, userId: null, role: "assistant", parts });
      await logLlmCall(
        truncated
          ? { ...base, ...usage, status: "SCHEMA_ERROR", errorCode: TRUNCATION_ERROR_CODE }
          : { ...base, ...usage, status: "OK" },
      );
    } catch (error) {
      console.error("[multi] Nie udało się zapisać odpowiedzi:", error instanceof Error ? error.message : "nieznany błąd");
      await logLlmCall({ ...base, ...usage, status: "ERROR", errorCode: "SAVE_FAILED" });
      return { status: "save_failed" };
    }
    return truncated ? { status: "truncated" } : { status: "completed" };
  }

  const truncation = withTruncationNotice(result.stream, `${assistantId}-truncated`);
  const uiStream = toUIMessageStream({
    stream: truncation.stream,
    tools,
    originalMessages: turn.messages,
    generateMessageId: () => assistantId,
    sendReasoning: false,
    onError: (error) => {
      console.error("[multi] Błąd wywołania modelu:", classifyLlmError(error).errorCode);
      return toUserFacingError(error);
    },
    onEnd: async ({ outcome, responseMessage }) => {
      endStarted = true;
      try {
        settle(await onEnd(outcome, responseMessage));
      } catch (error) {
        // Błąd zapisu logu nie może zostawić `finished` w zawieszeniu; wyjątek idzie dalej do AI SDK jak w wersji 1.
        settle({ status: "failed", errorCode: "END_HANDLER" });
        throw error;
      }
    },
  });

  // Siatka bezpieczeństwa: gdy strumień się zamknie, zepsuje albo zostanie anulowany bez wywołania `onEnd`,
  // `finished` i tak się rozwiąże.
  const settleWithoutEnd = () => {
    setTimeout(() => {
      if (!endStarted) settle({ status: "no_end" });
    }, 0);
  };
  const reader = uiStream.getReader();
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          settleWithoutEnd();
          return;
        }
        controller.enqueue(value);
      } catch (error) {
        controller.error(error);
        settleWithoutEnd();
      }
    },
    async cancel(reason) {
      settleWithoutEnd();
      await reader.cancel(reason);
    },
  });

  // Bez await: odpłyń strumień także po rozłączeniu klienta, żeby odpowiedź została zapisana.
  void result.consumeStream({ onError: () => {} });

  return { stream, finished };
}
