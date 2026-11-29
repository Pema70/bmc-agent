import { convertToModelMessages, safeValidateUIMessages } from "ai";
import { describe, expect, it } from "vitest";
import { adaptHistoryForMode } from "@/lib/ai/multi/history";
import { chatValidationTools, type ChatUIMessage } from "@/lib/schemas/chat";

const user = (text: string): ChatUIMessage => ({ id: `u-${text}`, role: "user", parts: [{ type: "text", text }] });

const consultPart = {
  type: "tool-consult_block_agents",
  toolCallId: "c1",
  state: "output-available",
  input: { zadania: [{ blockKey: "channels", brief: "Sprzedaż online." }] },
  output: { wyniki: [{ blockKey: "channels", propozycje: [], odrzucone: [], pytanie: null }] },
};
const proposePart = {
  type: "tool-propose_block_change",
  toolCallId: "p1",
  state: "output-available",
  input: { blockKey: "channels", operation: "add", before: null, after: "Sklep", rationale: "Z rozmowy." },
  output: { ok: true, proposal: { id: "prop-1", blockKey: "channels", operation: "add", before: null, after: "Sklep", rationale: "Z rozmowy." } },
};
const readPart = {
  type: "tool-read_attachment",
  toolCallId: "r1",
  state: "output-available",
  input: { attachmentId: "Z1" },
  output: { ok: false, error: "Brak." },
};

const assistant = (id: string, ...parts: unknown[]) => ({ id, role: "assistant", parts }) as unknown as ChatUIMessage;
const types = (messages: ChatUIMessage[]) => messages.map((m) => m.parts.map((p) => p.type));

describe("adaptHistoryForMode", () => {
  it("single: usuwa część consult_block_agents, tekst odpowiedzi zostaje", () => {
    const history = [user("Sprzedaję kawę"), assistant("a1", { type: "step-start" }, consultPart, { type: "text", text: "Zaproponowałem wpis." })];

    const adapted = adaptHistoryForMode(history, "single");

    expect(types(adapted)).toEqual([["text"], ["step-start", "text"]]);
  });

  it("multi: usuwa propose_block_change i read_attachment, zostawia ask_clarification, evaluate_bmc i tekst", () => {
    const clarification = { type: "tool-ask_clarification", toolCallId: "q1", state: "output-available", input: { question: "Kim są klienci?" }, output: { question: "Kim są klienci?" } };
    const history = [user("Start"), assistant("a1", proposePart, readPart, clarification, { type: "text", text: "Pytam." })];

    const adapted = adaptHistoryForMode(history, "multi");

    expect(types(adapted)).toEqual([["text"], ["tool-ask_clarification", "text"]]);
  });

  it("wiadomość bez treści po pominięciu jest usuwana; wiadomości bez takich części nie są zmieniane (te same obiekty)", () => {
    const plain = user("Cześć");
    const onlyConsult = assistant("a1", { type: "step-start" }, consultPart);

    const adapted = adaptHistoryForMode([plain, onlyConsult], "single");

    expect(adapted).toHaveLength(1);
    expect(adapted[0]).toBe(plain);
  });

  it("nie modyfikuje wejścia (kopia dla modelu)", () => {
    const message = assistant("a1", consultPart, { type: "text", text: "Tekst" });
    const history = [message];

    adaptHistoryForMode(history, "single");

    expect(history[0]).toBe(message);
    expect(message.parts).toHaveLength(2);
  });

  it("historia multi wczytana w trybie single: przechodzi walidację zapisu, a konwersja do wiadomości modelu nie zawiera nieistniejącego narzędzia", async () => {
    const history = [user("Sprzedaję kawę"), assistant("a1", consultPart, { type: "text", text: "Zaproponowałem wpis." }), user("Dzięki")];

    const validated = await safeValidateUIMessages<ChatUIMessage>({ messages: history, tools: chatValidationTools });
    expect(validated.success).toBe(true);

    const model = await convertToModelMessages(adaptHistoryForMode(history, "single"), { tools: {} });
    expect(JSON.stringify(model)).not.toContain("consult_block_agents");
    expect(JSON.stringify(model)).toContain("Zaproponowałem wpis.");
  });

  it("historia single wczytana w trybie multi: bez propose_block_change w wiadomościach modelu", async () => {
    const history = [user("Dodaj kanał"), assistant("a1", proposePart, { type: "text", text: "Zaproponowałem kanał." })];

    const model = await convertToModelMessages(adaptHistoryForMode(history, "multi"), { tools: {} });

    expect(JSON.stringify(model)).not.toContain("propose_block_change");
    expect(JSON.stringify(model)).toContain("Zaproponowałem kanał.");
  });
});
