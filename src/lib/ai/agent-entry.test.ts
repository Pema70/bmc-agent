import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ runChatTurn: vi.fn(), runMultiTurn: vi.fn() }));

vi.mock("@/lib/ai/chat-agent", () => ({ runChatTurn: mocks.runChatTurn }));
vi.mock("@/lib/ai/multi/run-multi-turn", () => ({ runMultiTurn: mocks.runMultiTurn }));

import { runAgentTurn } from "@/lib/ai/agent-entry";
import type { ChatTurn } from "@/lib/ai/chat-agent";
import type { ChatUIMessage } from "@/lib/schemas/chat";

const user = (text: string): ChatUIMessage => ({ id: "u", role: "user", parts: [{ type: "text", text }] });
const consultMessage = {
  id: "a1",
  role: "assistant",
  parts: [
    { type: "tool-consult_block_agents", toolCallId: "c1", state: "output-available", input: { zadania: [{ blockKey: "channels", brief: "x" }] }, output: { wyniki: [] } },
    { type: "text", text: "Zaproponowałem wpis." },
  ],
} as unknown as ChatUIMessage;

const turnWith = (messages: ChatUIMessage[]) => ({ projectId: "p1", userId: "u1", assistantId: "a2", messages }) as unknown as ChatTurn;
const result = () => ({ stream: new ReadableStream(), finished: Promise.resolve({ status: "completed" as const }) });

describe("runAgentTurn", () => {
  it("single: woła runChatTurn z sygnałem i zwraca jego wynik; historia bez części multi nie jest zmieniana", async () => {
    const out = result();
    mocks.runChatTurn.mockResolvedValueOnce(out);
    const signal = new AbortController().signal;
    const turn = turnWith([user("Cześć")]);

    await expect(runAgentTurn(turn, { mode: "single", signal })).resolves.toBe(out);
    expect(mocks.runChatTurn).toHaveBeenCalledWith(turn, { signal });
    expect(mocks.runMultiTurn).not.toHaveBeenCalled();
  });

  it("multi: woła runMultiTurn, nie runChatTurn", async () => {
    mocks.runChatTurn.mockClear();
    const out = result();
    mocks.runMultiTurn.mockResolvedValueOnce(out);
    const signal = new AbortController().signal;

    await expect(runAgentTurn(turnWith([user("Cześć")]), { mode: "multi", signal })).resolves.toBe(out);
    expect(mocks.runMultiTurn).toHaveBeenCalledWith(expect.objectContaining({ projectId: "p1" }), { signal });
    expect(mocks.runChatTurn).not.toHaveBeenCalled();
  });

  it("single: historia z częścią consult_block_agents trafia do modelu bez niej (tekst zostaje)", async () => {
    mocks.runChatTurn.mockResolvedValueOnce(result());

    await runAgentTurn(turnWith([user("Sprzedaję kawę"), consultMessage, user("Dzięki")]), { mode: "single" });

    const passed = mocks.runChatTurn.mock.calls.at(-1)?.[0] as ChatTurn;
    expect(passed.messages.map((m) => m.parts.map((p) => p.type))).toEqual([["text"], ["text"], ["text"]]);
  });
});
