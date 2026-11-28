import { createUIMessageStream } from "ai";
import { runChatTurn, type ChatTurn, type ChatTurnResult, type RunChatTurnResult } from "@/lib/ai/chat-agent";
import type { AgentMode } from "@/lib/ai/config";
import { saveChatMessage } from "@/lib/db/chat";
import type { ChatUIMessage } from "@/lib/schemas/chat";

export const MULTI_UNAVAILABLE_MESSAGE = "Tryb wieloagentowy (multi) nie jest jeszcze dostępny. Ustaw AGENT_MODE=single.";
export const MULTI_UNAVAILABLE_CODE = "MULTI_UNAVAILABLE";

/**
 * Tryb `multi` w kroku 11-1: bez wywołania modelu i bez kosztu. Odpowiedź asystenta jest zapisywana, żeby wiadomość
 * użytkownika (zapisana już w `prepareChatTurn`) nie została bez odpowiedzi.
 */
async function runMultiUnavailable(turn: ChatTurn): Promise<RunChatTurnResult> {
  const { projectId, assistantId } = turn;
  const parts: ChatUIMessage["parts"] = [{ type: "text", text: MULTI_UNAVAILABLE_MESSAGE }];

  let result: ChatTurnResult = { status: "failed", errorCode: MULTI_UNAVAILABLE_CODE };
  try {
    await saveChatMessage({ id: assistantId, projectId, userId: null, role: "assistant", parts });
  } catch (error) {
    console.error("[chat] Nie udało się zapisać odpowiedzi:", error instanceof Error ? error.message : "nieznany błąd");
    result = { status: "save_failed" };
  }

  const stream = createUIMessageStream<ChatUIMessage>({
    execute: ({ writer }) => {
      writer.write({ type: "text-start", id: assistantId });
      writer.write({ type: "text-delta", id: assistantId, delta: MULTI_UNAVAILABLE_MESSAGE });
      writer.write({ type: "text-end", id: assistantId });
    },
    onError: () => MULTI_UNAVAILABLE_MESSAGE,
  });
  return { stream, finished: Promise.resolve(result) };
}

/**
 * Dyspozytor trybu agenta. `prepareChatTurn` jest wspólny dla obu trybów. Tryb przekazuje wywołujący (po walidacji
 * `loadAgentMode` przed `prepareChatTurn`), żeby zła wartość niczego nie zapisała.
 */
export async function runAgentTurn(
  turn: ChatTurn,
  options: { mode: AgentMode; signal?: AbortSignal },
): Promise<RunChatTurnResult> {
  if (options.mode === "multi") {
    return runMultiUnavailable(turn);
  }
  return runChatTurn(turn, { signal: options.signal });
}
