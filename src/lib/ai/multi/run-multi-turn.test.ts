import { APICallError, simulateReadableStream, tool } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getChatModel: vi.fn(),
  saveChatMessage: vi.fn(),
  logLlmCall: vi.fn(),
  consultExecute: vi.fn(),
  evaluateExecute: vi.fn(),
  streamText: vi.fn(),
  toolContexts: [] as unknown[],
}));

vi.mock("@/lib/ai/log", () => ({ logLlmCall: mocks.logLlmCall }));
vi.mock("@/lib/db/chat", () => ({ saveChatMessage: mocks.saveChatMessage }));
vi.mock("@/lib/db/proposals", () => ({ createProposal: vi.fn() }));
vi.mock("@/lib/ai/tools/analyze-impact", async () => {
  const { z } = await import("zod");
  return { createAnalyzeImpactTool: () => tool({ description: "mock", inputSchema: z.object({}), execute: async () => ({ ok: true, analysisId: "an1" }) }) };
});
vi.mock("@/lib/ai/multi/consult-block-agents", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/multi/consult-block-agents")>();
  const { ConsultBlockAgentsInput } = await import("@/lib/schemas/multi");
  return {
    ...actual,
    createConsultBlockAgentsTool: (ctx: unknown) => {
      mocks.toolContexts.push(ctx);
      return tool({ description: "mock", inputSchema: ConsultBlockAgentsInput, execute: mocks.consultExecute });
    },
  };
});
vi.mock("@/lib/ai/tools/evaluate-bmc", async () => {
  const { z } = await import("zod");
  return { createEvaluateBmcTool: () => tool({ description: "mock", inputSchema: z.object({}), execute: mocks.evaluateExecute }) };
});
vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();
  mocks.streamText.mockImplementation(actual.streamText);
  return { ...actual, streamText: mocks.streamText };
});

import type { ChatTurn } from "@/lib/ai/chat-agent";
import { runMultiTurn } from "@/lib/ai/multi/run-multi-turn";
import { TRUNCATION_ERROR_CODE } from "@/lib/ai/truncation";
import { emptyBmcState } from "@/lib/schemas/bmc";

const state = { ...emptyBmcState(), channels: ["Sklep online"] };
const limits = {
  maxMessageChars: 2000,
  maxOutputTokens: 2000,
  maxSteps: 3,
  maxPendingProposals: 10,
  historyLimit: 20,
} as unknown as ChatTurn["limits"];

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
};

type Chunk = Record<string, unknown>;
const finish = (unified: "stop" | "length" | "tool-calls"): Chunk => ({ type: "finish", finishReason: { unified, raw: undefined }, usage });
const textChunks = (text: string, unified: "stop" | "length" = "stop"): Chunk[] => [
  { type: "text-start", id: "t1" },
  { type: "text-delta", id: "t1", delta: text },
  { type: "text-end", id: "t1" },
  finish(unified),
];
const toolCall = (toolName: string, input: unknown, id = "call-1"): Chunk[] => [
  { type: "tool-call", toolCallId: id, toolName, input: JSON.stringify(input) },
  finish("tool-calls"),
];

/** Model z kolejnymi krokami: każde wywołanie `doStream` zwraca kolejną tablicę fragmentów. */
function modelSteps(...steps: Chunk[][]) {
  let call = 0;
  return mockModel(
    new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({ chunks: (steps[Math.min(call++, steps.length - 1)] ?? []) as never[] }),
      }),
    }),
  );
}

function mockModel(model: MockLanguageModelV4) {
  mocks.getChatModel.mockReturnValue({ model, provider: "google", modelId: "gemini-3.5-flash-lite" });
  return model;
}

function makeTurn(overrides: Partial<ChatTurn> = {}): ChatTurn {
  return {
    projectId: "p1",
    userId: "u1",
    variant: { id: "v1", version: 3, state },
    project: { name: "Kawiarnia", description: "Opis" },
    limits,
    resolved: mocks.getChatModel("chat"),
    attachmentList: [],
    attachmentReadMaxChars: 8000,
    messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "Sprzedaję kawę online" }] }],
    assistantId: "msg-assistant-1" as ChatTurn["assistantId"],
    startedAt: Date.now(),
    ...overrides,
  };
}

async function drain(stream: ReadableStream): Promise<unknown[]> {
  const chunks: unknown[] = [];
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return chunks;
      chunks.push(value);
    }
  } catch {
    return chunks;
  }
}

const consultOutput = {
  wyniki: [
    {
      blockKey: "channels",
      propozycje: [{ id: "prop-1", blockKey: "channels", operation: "add", before: null, after: "Sklep internetowy", rationale: "Z rozmowy." }],
      odrzucone: [],
      pytanie: null,
    },
  ],
};
const consultInput = { zadania: [{ blockKey: "channels", brief: "Sprzedaż online." }] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.toolContexts.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.saveChatMessage.mockResolvedValue(undefined);
  mocks.logLlmCall.mockResolvedValue(undefined);
  mocks.consultExecute.mockResolvedValue(consultOutput);
  mocks.evaluateExecute.mockResolvedValue({ ok: true, evaluationId: "ev1" });
  mocks.getChatModel.mockReturnValue({ model: modelSteps(textChunks("Cześć")), provider: "google", modelId: "gemini-3.5-flash-lite" });
});

describe("runMultiTurn", () => {
  it("tura bez agentów (podziękowanie): odpowiedź zapisana, jeden wiersz multi_orchestrator z orch-v1, narzędzie agentów niewołane", async () => {
    const model = modelSteps(textChunks("Proszę bardzo."));
    const { stream, finished } = await runMultiTurn(makeTurn());
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "completed" });
    expect(mocks.consultExecute).not.toHaveBeenCalled();
    expect(mocks.saveChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({ id: "msg-assistant-1", projectId: "p1", userId: null, role: "assistant" }),
    );
    expect(mocks.logLlmCall).toHaveBeenCalledTimes(1);
    expect(mocks.logLlmCall).toHaveBeenCalledWith(
      expect.objectContaining({ operation: "multi_orchestrator", promptVersion: "orch-v1", status: "OK", projectId: "p1", userId: "u1", stepCount: 1 }),
    );
    // Prompt systemowy orkiestratora, a narzędzia to dokładnie zestaw multi (bez propose_block_change i read_attachment).
    const call = model.doStreamCalls[0];
    expect(JSON.stringify(call.prompt)).toContain("orkiestratorem");
    expect(call.tools?.map((t) => t.name).sort()).toEqual(["analyze_impact", "ask_clarification", "consult_block_agents", "evaluate_bmc"]);
  });

  it("tura z agentami: wynik narzędzia trafia do odpowiedzi i jest zapisany, kontekst narzędzia ma stan, wersję i okno wiadomości", async () => {
    modelSteps(toolCall("consult_block_agents", consultInput), textChunks("Zaproponowałem wpis w kanałach."));
    const { stream, finished } = await runMultiTurn(makeTurn());
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "completed" });
    expect(mocks.consultExecute).toHaveBeenCalledTimes(1);
    expect(mocks.consultExecute.mock.calls[0][0]).toEqual(consultInput);

    const saved = mocks.saveChatMessage.mock.calls[0][0];
    const toolPart = saved.parts.find((part: { type: string }) => part.type === "tool-consult_block_agents");
    expect(toolPart).toMatchObject({ state: "output-available", output: consultOutput });
    expect(mocks.logLlmCall).toHaveBeenCalledWith(expect.objectContaining({ operation: "multi_orchestrator", status: "OK", stepCount: 2 }));

    expect(mocks.toolContexts[0]).toMatchObject({
      projectId: "p1",
      userId: "u1",
      variantId: "v1",
      version: 3,
      maxPending: 10,
      maxParallel: 3,
      state,
      recentMessages: [{ role: "user", text: "Sprzedaję kawę online" }],
      limits: { maxOutputTokens: 2000, maxProposalsPerAgent: 4 },
    });
  });

  it("ask_clarification kończy turę (bez kroku z tekstem po pytaniu)", async () => {
    const model = modelSteps(toolCall("ask_clarification", { question: "Kim są klienci?" }), textChunks("Nie powinno być wywołane"));
    const { stream, finished } = await runMultiTurn(makeTurn());
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "completed" });
    expect(model.doStreamCalls).toHaveLength(1);
    expect(mocks.logLlmCall).toHaveBeenCalledWith(expect.objectContaining({ operation: "multi_orchestrator", status: "OK", stepCount: 1 }));
  });

  it("ocena na prośbę: evaluate_bmc przez wspólną bramkę, bez agentów", async () => {
    modelSteps(toolCall("evaluate_bmc", {}), textChunks("Ocena gotowa."));
    const { stream, finished } = await runMultiTurn(makeTurn());
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "completed" });
    expect(mocks.evaluateExecute).toHaveBeenCalledTimes(1);
    expect(mocks.consultExecute).not.toHaveBeenCalled();
  });

  it("ucięcie limitem długości: znacznik zapisany, log SCHEMA_ERROR / TRUNCATED, status truncated", async () => {
    modelSteps(textChunks("Początek odpowiedzi", "length"));
    const { stream, finished } = await runMultiTurn(makeTurn());
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "truncated" });
    expect(mocks.saveChatMessage).toHaveBeenCalledWith(expect.objectContaining({ role: "assistant" }));
    expect(mocks.logLlmCall).toHaveBeenCalledWith(
      expect.objectContaining({ operation: "multi_orchestrator", status: "SCHEMA_ERROR", errorCode: TRUNCATION_ERROR_CODE }),
    );
  });

  it("ucięcie w trakcie wywołania narzędzia: nieukończone wywołanie nie trafia do zapisu", async () => {
    modelSteps([
      { type: "tool-input-start", id: "call-1", toolName: "consult_block_agents" },
      { type: "tool-input-delta", id: "call-1", delta: '{"zadania":[{"blockKey":"chan' },
      finish("length"),
    ]);
    const { stream, finished } = await runMultiTurn(makeTurn());
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "truncated" });
    const saved = mocks.saveChatMessage.mock.calls[0][0];
    expect(saved.parts.some((part: { type: string }) => part.type === "tool-consult_block_agents")).toBe(false);
  });

  it("błąd dostawcy przed pierwszym tokenem: finished = failed, log błędu, brak zapisu asystenta", async () => {
    mockModel(
      new MockLanguageModelV4({
        doStream: async () => {
          throw new APICallError({ message: "Bad request", url: "https://example.test", requestBodyValues: {}, statusCode: 400, isRetryable: false });
        },
      }),
    );
    const { stream, finished } = await runMultiTurn(makeTurn());
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "failed", errorCode: "400" });
    expect(mocks.saveChatMessage).not.toHaveBeenCalled();
    expect(mocks.logLlmCall).toHaveBeenCalledTimes(1);
    expect(mocks.logLlmCall).toHaveBeenCalledWith(expect.objectContaining({ operation: "multi_orchestrator" }));
  });

  it("przerwanie w trakcie odpowiedzi: finished = aborted, log ABORTED, odpowiedź nie jest zapisywana; sygnał trafia do narzędzia agentów", async () => {
    const controller = new AbortController();
    mockModel(
      new MockLanguageModelV4({
        doStream: async () => ({
          stream: new ReadableStream({
            start(streamController) {
              streamController.enqueue({ type: "text-start", id: "t1" });
              streamController.enqueue({ type: "text-delta", id: "t1", delta: "Zaczynam" });
              controller.signal.addEventListener("abort", () => streamController.error(new DOMException("Przerwano", "AbortError")));
            },
          }),
        }),
      }),
    );
    const { stream, finished } = await runMultiTurn(makeTurn(), { signal: controller.signal });
    const reading = drain(stream);
    controller.abort();
    await reading;

    await expect(finished).resolves.toEqual({ status: "aborted" });
    expect(mocks.saveChatMessage).not.toHaveBeenCalled();
    expect(mocks.logLlmCall).toHaveBeenCalledWith(expect.objectContaining({ operation: "multi_orchestrator", status: "ERROR", errorCode: "ABORTED" }));
    expect((mocks.toolContexts[0] as { abortSignal?: AbortSignal }).abortSignal).toBe(controller.signal);
  });

  it("przerwanie przed startem (sygnał już przerwany): aborted, brak zapisu", async () => {
    modelSteps(textChunks("Nie powinno być widoczne"));
    const controller = new AbortController();
    controller.abort();
    const { stream, finished } = await runMultiTurn(makeTurn(), { signal: controller.signal });
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "aborted" });
    expect(mocks.saveChatMessage).not.toHaveBeenCalled();
  });

  it("odbiorca anuluje strumień przed końcem: finished = aborted, bez zapisu odpowiedzi", async () => {
    modelSteps(textChunks("Długa odpowiedź"));
    const { stream, finished } = await runMultiTurn(makeTurn());
    await stream.cancel();

    await expect(finished).resolves.toEqual({ status: "aborted" });
    expect(mocks.saveChatMessage).not.toHaveBeenCalled();
  });

  it("strumień zepsuty w połowie: onEnd z outcome failed rozwiązuje finished", async () => {
    mockModel(
      new MockLanguageModelV4({
        doStream: async () => ({
          stream: new ReadableStream({
            start(streamController) {
              streamController.enqueue({ type: "text-start", id: "t1" });
              streamController.error(new Error("zerwane połączenie"));
            },
          }),
        }),
      }),
    );
    const { stream, finished } = await runMultiTurn(makeTurn());
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "failed", errorCode: "Error" });
  });

  it("wyjątek w obsłudze zakończenia (log się wywraca): finished = failed END_HANDLER", async () => {
    mocks.logLlmCall.mockRejectedValue(new Error("baza niedostępna"));
    const { stream, finished } = await runMultiTurn(makeTurn());
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "failed", errorCode: "END_HANDLER" });
  });

  it("zapis odpowiedzi się nie udaje: finished = save_failed, log SAVE_FAILED", async () => {
    mocks.saveChatMessage.mockRejectedValue(new Error("baza niedostępna"));
    const { stream, finished } = await runMultiTurn(makeTurn());
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "save_failed" });
    expect(mocks.logLlmCall).toHaveBeenCalledWith(expect.objectContaining({ operation: "multi_orchestrator", status: "ERROR", errorCode: "SAVE_FAILED" }));
  });

  it("odpowiedź niezgodna ze schematem (wynik narzędzia): invalid_response, log INVALID_RESPONSE, bez zapisu", async () => {
    mocks.consultExecute.mockResolvedValue({ wyniki: [{ blockKey: "channels" }] });
    modelSteps(toolCall("consult_block_agents", consultInput), textChunks("Gotowe."));
    const { stream, finished } = await runMultiTurn(makeTurn());
    await drain(stream);

    await expect(finished).resolves.toEqual({ status: "invalid_response" });
    expect(mocks.saveChatMessage).not.toHaveBeenCalled();
    expect(mocks.logLlmCall).toHaveBeenCalledWith(expect.objectContaining({ status: "SCHEMA_ERROR", errorCode: "INVALID_RESPONSE" }));
  });

  it("wyjątek w streamText: runMultiTurn odrzuca Promise i nic nie jest zapisywane ani logowane", async () => {
    mocks.streamText.mockImplementationOnce(() => {
      throw new Error("błąd streamText");
    });

    await expect(runMultiTurn(makeTurn())).rejects.toThrow("błąd streamText");
    expect(mocks.saveChatMessage).not.toHaveBeenCalled();
    expect(mocks.logLlmCall).not.toHaveBeenCalled();
  });

  it("poziom myślenia: bez ustawienia pola reasoning nie ma, z ustawieniem model je dostaje", async () => {
    const without = modelSteps(textChunks("Cześć"));
    await drain((await runMultiTurn(makeTurn())).stream);
    expect("reasoning" in mocks.streamText.mock.calls[0][0]).toBe(false);
    expect(without.doStreamCalls[0].reasoning).toBeUndefined();

    mocks.streamText.mockClear();
    const withLevel = modelSteps(textChunks("Cześć"));
    await drain((await runMultiTurn(makeTurn({ limits: { ...limits, reasoning: "low" } }))).stream);
    expect(withLevel.doStreamCalls[0].reasoning).toBe("low");
  });
});
