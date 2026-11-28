import { NoObjectGeneratedError, Output, generateText } from "ai";
import { classifyLlmError } from "@/lib/ai/errors";
import { logLlmCall, type TokenUsage } from "@/lib/ai/log";
import type { ResolvedModel } from "@/lib/ai/models";
import { describeSchemaFailure } from "@/lib/ai/object-error-diagnostics";
import {
  BLOCK_AGENT_PROMPT_VERSION,
  buildBlockAgentInput,
  buildBlockAgentSystemPrompt,
  type RecentMessage,
} from "@/lib/ai/multi/prompts/block-agent";
import type { AttachmentListEntry } from "@/lib/ai/prompts/context";
import type { ReasoningLevel } from "@/lib/ai/config";
import type { BmcState } from "@/lib/schemas/bmc";
import { BlockAgentOutput, type BlockAgentTask } from "@/lib/schemas/multi";

const MAX_RETRIES = 2;

export const ABORTED_MESSAGE = "Przerwano.";
const SCHEMA_MESSAGE = "Agent bloku zwrócił odpowiedź w niepoprawnym formacie.";

export type BlockAgentContext = {
  projectId: string;
  userId: string;
  resolved: ResolvedModel;
  project: { name: string; description: string };
  /** Zatwierdzony stan wariantu z początku tury (bez propozycji PENDING). */
  state: BmcState;
  attachments: AttachmentListEntry[];
  recentMessages: RecentMessage[];
  limits: { maxOutputTokens: number; reasoning?: ReasoningLevel; maxProposalsPerAgent: number };
  abortSignal?: AbortSignal;
};

export type BlockAgentRun =
  | { ok: true; output: BlockAgentOutput }
  | { ok: false; code: "SCHEMA" | "PROVIDER" | "CONFIG" | "ABORTED"; message: string };

/**
 * Jedno wywołanie modelu dla jednego bloku: bez narzędzi, wynik jako obiekt Zod. Dane (projekt, stan, załączniki,
 * ostatnie wiadomości, brief orkiestratora) trafiają do promptu wyłącznie w blokach danych. Wiersz `LlmCallLog`
 * (`multi_block_<blockKey>`) ma `projectId` i `userId`, więc koszt liczy się po projekcie, a tokeny wchodzą do dziennego
 * limitu użytkownika. Nigdy nie rzuca wyjątku: błąd zwraca jako wynik, żeby awaria jednego agenta nie przerwała reszty.
 */
export async function runBlockAgent(ctx: BlockAgentContext, task: BlockAgentTask): Promise<BlockAgentRun> {
  const { resolved } = ctx;
  const startedAt = Date.now();
  const base = {
    projectId: ctx.projectId,
    userId: ctx.userId,
    operation: `multi_block_${task.blockKey}`,
    provider: resolved.provider,
    modelId: resolved.modelId,
    promptVersion: BLOCK_AGENT_PROMPT_VERSION,
  };
  const duration = () => Date.now() - startedAt;

  try {
    const result = await generateText({
      model: resolved.model,
      system: buildBlockAgentSystemPrompt(task.blockKey, ctx.limits.maxProposalsPerAgent),
      prompt: buildBlockAgentInput({
        project: ctx.project,
        state: ctx.state,
        attachments: ctx.attachments,
        recentMessages: ctx.recentMessages,
        brief: task.brief,
      }),
      output: Output.object({
        schema: BlockAgentOutput,
        name: "block_agent_output",
        description: "Propozycje zmian wpisów w jednym bloku BMC i ewentualne jedno pytanie do użytkownika.",
      }),
      maxOutputTokens: ctx.limits.maxOutputTokens,
      maxRetries: MAX_RETRIES,
      abortSignal: ctx.abortSignal,
      ...(ctx.limits.reasoning ? { reasoning: ctx.limits.reasoning } : {}),
    });
    const usage: TokenUsage = {
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      reasoningTokens: result.usage.outputTokenDetails?.reasoningTokens,
    };

    // Druga, jawna walidacja: dalej idzie wyłącznie obiekt zgodny z naszym schematem.
    const parsed = BlockAgentOutput.safeParse(result.output);
    if (!parsed.success) {
      await logLlmCall({ ...base, durationMs: duration(), usage, stepCount: 1, status: "SCHEMA_ERROR", errorCode: "INVALID_RESPONSE" });
      return { ok: false, code: "SCHEMA", message: SCHEMA_MESSAGE };
    }
    await logLlmCall({ ...base, durationMs: duration(), usage, stepCount: 1, status: "OK" });
    return { ok: true, output: parsed.data };
  } catch (error) {
    // Przerwanie przez użytkownika (sygnał tury) to nie błąd dostawcy.
    if (ctx.abortSignal?.aborted) {
      await logLlmCall({ ...base, durationMs: duration(), status: "ERROR", errorCode: "ABORTED" });
      return { ok: false, code: "ABORTED", message: ABORTED_MESSAGE };
    }

    if (NoObjectGeneratedError.isInstance(error)) {
      console.error(
        `[multi] Odpowiedź agenta niezgodna ze schematem (blok ${task.blockKey}, finishReason ${error.finishReason ?? "brak"}): ${describeSchemaFailure(error)}`,
      );
      await logLlmCall({
        ...base,
        durationMs: duration(),
        usage: error.usage
          ? {
              inputTokens: error.usage.inputTokens,
              outputTokens: error.usage.outputTokens,
              reasoningTokens: error.usage.outputTokenDetails?.reasoningTokens,
            }
          : undefined,
        stepCount: 1,
        status: "SCHEMA_ERROR",
        errorCode: error.finishReason === "length" ? "TRUNCATED" : "INVALID_RESPONSE",
      });
      return { ok: false, code: "SCHEMA", message: SCHEMA_MESSAGE };
    }

    const classified = classifyLlmError(error);
    console.error("[multi] Błąd wywołania modelu agenta:", classified.errorCode);
    await logLlmCall({ ...base, durationMs: duration(), status: classified.status, errorCode: classified.errorCode });
    return { ok: false, code: classified.kind === "CONFIG" ? "CONFIG" : "PROVIDER", message: classified.message };
  }
}
