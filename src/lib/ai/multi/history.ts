import type { AgentMode } from "@/lib/ai/config";
import type { ChatUIMessage } from "@/lib/schemas/chat";

// Części narzędzi, których dany tryb nie ma: do modelu nie mogą trafić wywołania nieistniejących narzędzi.
const SINGLE_ONLY_PARTS = new Set(["tool-propose_block_change", "tool-read_attachment"]);
const MULTI_ONLY_PARTS = new Set(["tool-consult_block_agents"]);

function unsupportedParts(mode: AgentMode): Set<string> {
  return mode === "multi" ? SINGLE_ONLY_PARTS : MULTI_ONLY_PARTS;
}

// Część niosąca treść dla modelu (tekst albo wywołanie narzędzia); sam `step-start` nie jest treścią.
function hasContent(part: ChatUIMessage["parts"][number]): boolean {
  return part.type === "text" || part.type.startsWith("tool-");
}

/**
 * Historia przekazywana modelowi w danym trybie: pomija części narzędzi, których ten tryb nie ma (`single` nie ma
 * `consult_block_agents`, `multi` nie ma `propose_block_change` ani `read_attachment`). Części są pomijane w całości, bez
 * zastępowania ich zdaniami (model nie ma naśladować sztucznych komunikatów); tekst odpowiedzi asystenta zostaje i niesie
 * kontekst. Wiadomość, której po pominięciu nie zostaje żadna treść, jest usuwana. Wiadomości bez takich części nie są
 * zmieniane. Dotyczy wyłącznie kopii dla modelu: zapis i wyświetlanie historii w interfejsie się nie zmieniają.
 */
export function adaptHistoryForMode(messages: ChatUIMessage[], mode: AgentMode): ChatUIMessage[] {
  const unsupported = unsupportedParts(mode);
  const adapted: ChatUIMessage[] = [];
  for (const message of messages) {
    if (!message.parts.some((part) => unsupported.has(part.type))) {
      adapted.push(message);
      continue;
    }
    const parts = message.parts.filter((part) => !unsupported.has(part.type));
    if (parts.some(hasContent)) {
      adapted.push({ ...message, parts });
    }
  }
  return adapted;
}
