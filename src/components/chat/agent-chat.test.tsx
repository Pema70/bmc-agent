import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatUIMessage } from "@/lib/schemas/chat";

const mocks = vi.hoisted(() => ({ useChat: vi.fn(), registerProposals: vi.fn() }));

vi.mock("@ai-sdk/react", () => ({ useChat: mocks.useChat }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/bmc/variant-workspace", () => ({
  useVariantWorkspace: () => ({ registerProposals: mocks.registerProposals, proposals: {} }),
}));
// Karty mają własne testy i konteksty; tu sprawdzamy tylko, które propozycje i teksty czat renderuje.
vi.mock("@/components/chat/proposal-card", () => ({
  ProposalCard: ({ proposal, status }: { proposal: { id: string; after: string | null }; status?: string }) => (
    <div data-testid="karta">{`${proposal.id}:${proposal.after}:${status ?? "brak"}`}</div>
  ),
}));
vi.mock("@/components/chat/evaluation-card", () => ({ EvaluationCard: () => null }));
vi.mock("@/components/chat/impact-card", () => ({ ImpactCard: () => null }));

import { AgentChat } from "@/components/chat/agent-chat";

const proposal = (id: string, blockKey: "channels" | "key_resources") => ({
  id,
  blockKey,
  operation: "add" as const,
  before: null,
  after: `Wpis ${id}`,
  rationale: "Z rozmowy.",
});

const input2 = { zadania: [{ blockKey: "channels", brief: "a" }, { blockKey: "key_resources", brief: "b" }] };

function assistantWith(part: unknown): ChatUIMessage {
  return { id: "a-nowa", role: "assistant", parts: [part] } as unknown as ChatUIMessage;
}

function render(messages: ChatUIMessage[], status = "streaming", initialMessages: ChatUIMessage[] = []) {
  mocks.useChat.mockReturnValue({ messages, sendMessage: vi.fn(), status, error: undefined, stop: vi.fn() });
  return renderToStaticMarkup(<AgentChat projectId="p1" variantId="v1" initialMessages={initialMessages} />);
}

describe("AgentChat: tool-consult_block_agents", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("wywołanie w trakcie przygotowania: „Wybieram agentów…”", () => {
    const html = render([assistantWith({ type: "tool-consult_block_agents", toolCallId: "c1", state: "input-streaming", input: { zadania: [] } })]);

    expect(html).toContain("Wybieram agentów…");
    expect(html).not.toContain("To może potrwać");
  });

  it("wywołanie kompletne, agenci pracują: „Konsultuję agentów: 2 bloki…” z odmianą", () => {
    const html = render([assistantWith({ type: "tool-consult_block_agents", toolCallId: "c1", state: "input-available", input: input2 })]);

    expect(html).toContain("Konsultuję agentów: 2 bloki…");
    expect(html).toContain("Agenci pracują równolegle. To może potrwać do ok. minuty.");
    expect(html).not.toContain("karta");
  });

  it("wynik: karty propozycji ze wszystkich bloków (PENDING dla świeżej wiadomości), bez wskaźnika", () => {
    const output = {
      wyniki: [
        { blockKey: "channels", propozycje: [proposal("p1", "channels"), proposal("p2", "channels")], odrzucone: [], pytanie: null },
        { blockKey: "key_resources", propozycje: [proposal("p3", "key_resources")], odrzucone: ["Duplikat."], pytanie: null },
      ],
    };
    const html = render([assistantWith({ type: "tool-consult_block_agents", toolCallId: "c1", state: "output-available", input: input2, output })]);

    expect(html).toContain("p1:Wpis p1:PENDING");
    expect(html).toContain("p2:Wpis p2:PENDING");
    expect(html).toContain("p3:Wpis p3:PENDING");
    expect(html).not.toContain("Konsultuję agentów");
    // Powody odrzuceń opisuje orkiestrator tekstem; karty ich nie pokazują.
    expect(html).not.toContain("Duplikat.");
  });

  it("wiadomość z historii (initialMessages): status nieznany, bez przycisków (undefined)", () => {
    const output = { wyniki: [{ blockKey: "channels", propozycje: [proposal("p1", "channels")], odrzucone: [], pytanie: null }] };
    const message = { ...assistantWith({ type: "tool-consult_block_agents", toolCallId: "c1", state: "output-available", input: input2, output }), id: "stara" };

    const html = render([message], "ready", [message]);

    expect(html).toContain("p1:Wpis p1:brak");
  });

  it("błąd narzędzia: komunikat po polsku", () => {
    const html = render([
      assistantWith({ type: "tool-consult_block_agents", toolCallId: "c1", state: "output-error", input: input2, errorText: "x" }),
    ]);

    expect(html).toContain("Konsultacja agentów nie powiodła się.");
  });
});
