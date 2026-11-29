import { runChatTurn, type ChatTurn, type RunChatTurnResult } from "@/lib/ai/chat-agent";
import type { AgentMode } from "@/lib/ai/config";
import { adaptHistoryForMode } from "@/lib/ai/multi/history";
import { runMultiTurn } from "@/lib/ai/multi/run-multi-turn";

/**
 * Dyspozytor trybu agenta. `prepareChatTurn` jest wspólny dla obu trybów. Tryb przekazuje wywołujący (po walidacji
 * `loadAgentMode` przed `prepareChatTurn`), żeby zła wartość niczego nie zapisała. Historia przekazywana modelowi jest
 * dopasowana do trybu (bez części narzędzi, których tryb nie ma), więc zmiana trybu w trakcie projektu nie psuje tury.
 */
export async function runAgentTurn(
  turn: ChatTurn,
  options: { mode: AgentMode; signal?: AbortSignal },
): Promise<RunChatTurnResult> {
  const adapted: ChatTurn = { ...turn, messages: adaptHistoryForMode(turn.messages, options.mode) };
  if (options.mode === "multi") {
    return runMultiTurn(adapted, { signal: options.signal });
  }
  return runChatTurn(adapted, { signal: options.signal });
}
