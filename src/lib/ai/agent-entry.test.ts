import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  runChatTurn: vi.fn(),
  saveChatMessage: vi.fn(),
  logLlmCall: vi.fn(),
}));

vi.mock("@/lib/ai/chat-agent", () => ({ runChatTurn: mocks.runChatTurn }));
vi.mock("@/lib/db/chat", () => ({ saveChatMessage: mocks.saveChatMessage }));
vi.mock("@/lib/ai/log", () => ({ logLlmCall: mocks.logLlmCall }));

import { MULTI_UNAVAILABLE_CODE, MULTI_UNAVAILABLE_MESSAGE, runAgentTurn } from "@/lib/ai/agent-entry";
import type { ChatTurn } from "@/lib/ai/chat-agent";

const turn = { projectId: "p1", userId: "u1", assistantId: "a1" } as unknown as ChatTurn;

async function readAll(stream: ReadableStream): Promise<unknown[]> {
  const chunks: unknown[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return chunks;
    chunks.push(value);
  }
}

describe("runAgentTurn", () => {
  it("single: woła runChatTurn z sygnałem i zwraca jego wynik", async () => {
    const result = { stream: new ReadableStream(), finished: Promise.resolve({ status: "completed" as const }) };
    mocks.runChatTurn.mockResolvedValueOnce(result);
    const signal = new AbortController().signal;

    await expect(runAgentTurn(turn, { mode: "single", signal })).resolves.toBe(result);
    expect(mocks.runChatTurn).toHaveBeenCalledWith(turn, { signal });
    expect(mocks.saveChatMessage).not.toHaveBeenCalled();
  });

  it("multi: zapisuje odpowiedź asystenta, streamuje komunikat, nie woła modelu ani logu", async () => {
    mocks.runChatTurn.mockClear();
    mocks.saveChatMessage.mockResolvedValueOnce(undefined);

    const { stream, finished } = await runAgentTurn(turn, { mode: "multi" });
    const chunks = await readAll(stream);

    expect(mocks.runChatTurn).not.toHaveBeenCalled();
    expect(mocks.logLlmCall).not.toHaveBeenCalled();
    expect(mocks.saveChatMessage).toHaveBeenCalledWith({
      id: "a1",
      projectId: "p1",
      userId: null,
      role: "assistant",
      parts: [{ type: "text", text: MULTI_UNAVAILABLE_MESSAGE }],
    });
    expect(chunks).toContainEqual({ type: "text-delta", id: "a1", delta: MULTI_UNAVAILABLE_MESSAGE });
    await expect(finished).resolves.toEqual({ status: "failed", errorCode: MULTI_UNAVAILABLE_CODE });
  });

  it("multi: błąd zapisu nie przerywa strumienia, wynik to save_failed", async () => {
    mocks.saveChatMessage.mockRejectedValueOnce(new Error("baza"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { stream, finished } = await runAgentTurn(turn, { mode: "multi" });
    const chunks = await readAll(stream);

    expect(chunks).toContainEqual({ type: "text-delta", id: "a1", delta: MULTI_UNAVAILABLE_MESSAGE });
    await expect(finished).resolves.toEqual({ status: "save_failed" });
    spy.mockRestore();
  });
});
