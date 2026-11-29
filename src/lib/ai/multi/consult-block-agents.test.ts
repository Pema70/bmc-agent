import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ logLlmCall: vi.fn(), createProposal: vi.fn() }));

vi.mock("@/lib/ai/log", () => ({ logLlmCall: mocks.logLlmCall }));
vi.mock("@/lib/db/proposals", () => ({ createProposal: mocks.createProposal }));

import {
  buildRecentMessages,
  consultBlockAgents,
  createConsultBlockAgentsTool,
  type ConsultBlockAgentsContext,
} from "@/lib/ai/multi/consult-block-agents";
import { BLOCK_KEYS, emptyBmcState, type BlockKey } from "@/lib/schemas/bmc";
import type { ChatUIMessage } from "@/lib/schemas/chat";

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 50, text: 50, reasoning: undefined },
};

type Behaviour = (block: BlockKey, abortSignal?: AbortSignal) => Promise<unknown> | unknown;

const addFor = (blockKey: BlockKey, after = `Wpis ${blockKey}`) => ({
  blockKey,
  operation: "add",
  before: null,
  after,
  rationale: "Z rozmowy.",
});

/** Model, który odczytuje blok z promptu systemowego i odpowiada według `behaviour`. */
function modelFor(behaviour: Behaviour) {
  return new MockLanguageModelV4({
    doGenerate: async ({ prompt, abortSignal }) => {
      const system = JSON.stringify(prompt);
      const block = /blockKey równy (\w+)/.exec(system)?.[1] as BlockKey;
      const value = await behaviour(block, abortSignal);
      return {
        content: [{ type: "text", text: JSON.stringify(value) }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
      };
    },
  });
}

function makeCtx(model: MockLanguageModelV4, overrides: Partial<ConsultBlockAgentsContext> = {}): ConsultBlockAgentsContext {
  return {
    projectId: "p1",
    userId: "u1",
    variantId: "v1",
    version: 7,
    maxPending: 20,
    maxParallel: 3,
    resolved: { model, provider: "google", modelId: "gemini-3.8-flash" },
    project: { name: "Kawiarnia", description: "Sprzedaż kawy" },
    state: emptyBmcState(),
    attachments: [],
    recentMessages: [{ role: "user", text: "Sprzedaję kawę online." }],
    limits: { maxOutputTokens: 2000, maxProposalsPerAgent: 4 },
    ...overrides,
  };
}

const task = (blockKey: BlockKey) => ({ blockKey, brief: `Fakty o ${blockKey}.` });
const tick = (ms = 5) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function okProposal(change: { blockKey: string; operation: string; before: string | null; after: string | null; rationale: string }, n: number) {
  return { ok: true, proposal: { id: `prop-${n}`, ...change, sourceKind: "CONVERSATION", sourceAttachmentName: null } };
}

describe("consultBlockAgents", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    let n = 0;
    mocks.createProposal.mockImplementation(async (args: { change: Parameters<typeof okProposal>[0] }) => okProposal(args.change, ++n));
  });

  it("zapisuje propozycje w kolejności BLOCK_KEYS mimo odwrotnej kolejności zadań i zakończenia", async () => {
    const order: BlockKey[] = ["cost_structure", "channels", "customer_segments"];
    const model = modelFor(async (block) => {
      // Im wcześniej w zadaniach, tym dłużej trwa, więc kończą się w odwrotnej kolejności.
      await tick((order.length - order.indexOf(block)) * 8);
      return { propozycje: [addFor(block)], pytanie: null };
    });

    const result = await consultBlockAgents(makeCtx(model, { maxParallel: 9 }), { zadania: order.map(task) });

    const expectedOrder = BLOCK_KEYS.filter((key) => order.includes(key));
    expect(result.wyniki.map((r) => r.blockKey)).toEqual(expectedOrder);
    expect(mocks.createProposal.mock.calls.map((call) => call[0].change.blockKey)).toEqual(expectedOrder);
  });

  it("przekazuje projectId, variantId, createdById, baseVersion i maxPending; stan nie jest zmieniany", async () => {
    const model = modelFor((block) => ({ propozycje: [addFor(block)], pytanie: null }));
    const ctx = makeCtx(model, { maxPending: 12 });

    const result = await consultBlockAgents(ctx, { zadania: [task("channels")] });

    expect(mocks.createProposal).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "p1", variantId: "v1", createdById: "u1", baseVersion: 7 }),
      12,
    );
    expect(result.wyniki[0].propozycje).toHaveLength(1);
    expect(ctx.state).toEqual(emptyBmcState());
  });

  it("limit współbieżności: nigdy więcej niż maxParallel agentów naraz", async () => {
    let active = 0;
    let maxActive = 0;
    const model = modelFor(async (block) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await tick(10);
      active -= 1;
      return { propozycje: [], pytanie: `Pytanie ${block}?` };
    });

    const result = await consultBlockAgents(makeCtx(model, { maxParallel: 2 }), { zadania: BLOCK_KEYS.slice(0, 5).map(task) });

    expect(maxActive).toBe(2);
    expect(result.wyniki).toHaveLength(5);
    expect(result.wyniki.every((r) => r.pytanie !== null)).toBe(true);
  });

  it("propozycja spoza własnego bloku jest odrzucona i niezapisana, własne propozycje agenta zostają", async () => {
    const model = modelFor(() => ({ propozycje: [addFor("cost_structure"), addFor("channels")], pytanie: null }));

    const result = await consultBlockAgents(makeCtx(model), { zadania: [task("channels")] });

    expect(result.wyniki[0].propozycje).toHaveLength(1);
    expect(result.wyniki[0].propozycje[0].blockKey).toBe("channels");
    expect(result.wyniki[0].odrzucone).toEqual(["Propozycja dotyczy innego bloku niż przydzielony agentowi."]);
    expect(mocks.createProposal).toHaveBeenCalledTimes(1);
  });

  it("odrzuca propozycję niewykonalną względem stanu (checkProposable) i źródło z załącznika", async () => {
    const model = modelFor(() => ({
      propozycje: [
        { blockKey: "channels", operation: "remove", before: "Nie ma takiego wpisu", after: null, rationale: "x" },
        { ...addFor("channels", "Z pliku"), sourceKind: "attachment", sourceAttachmentId: "Z1" },
      ],
      pytanie: null,
    }));

    const result = await consultBlockAgents(makeCtx(model), { zadania: [task("channels")] });

    expect(result.wyniki[0].propozycje).toHaveLength(0);
    expect(result.wyniki[0].odrzucone).toHaveLength(2);
    expect(result.wyniki[0].odrzucone[1]).toBe("Załączniki nie są dostępne w trybie multi.");
    expect(mocks.createProposal).not.toHaveBeenCalled();
  });

  it("model_knowledge zapisuje źródło MODEL_KNOWLEDGE, brak źródła nie ustawia go", async () => {
    const model = modelFor(() => ({
      propozycje: [{ ...addFor("channels", "Własna wiedza"), sourceKind: "model_knowledge" }, addFor("channels", "Z rozmowy")],
      pytanie: null,
    }));

    await consultBlockAgents(makeCtx(model), { zadania: [task("channels")] });

    expect(mocks.createProposal.mock.calls[0][0].source).toEqual({ kind: "MODEL_KNOWLEDGE" });
    expect(mocks.createProposal.mock.calls[1][0]).not.toHaveProperty("source");
  });

  it("DUPLICATE_PENDING i LIMIT z bazy trafiają do odrzuconych z polskim powodem, bez identyfikatorów", async () => {
    mocks.createProposal.mockReset();
    mocks.createProposal.mockResolvedValueOnce({ ok: false, error: "DUPLICATE_PENDING" });
    mocks.createProposal.mockResolvedValueOnce({ ok: false, error: "LIMIT" });
    const model = modelFor(() => ({ propozycje: [addFor("channels", "A"), addFor("channels", "B")], pytanie: null }));

    const result = await consultBlockAgents(makeCtx(model, { maxPending: 5 }), { zadania: [task("channels")] });

    expect(result.wyniki[0].propozycje).toHaveLength(0);
    expect(result.wyniki[0].odrzucone).toEqual([
      "Taka propozycja już czeka na decyzję użytkownika.",
      "Czeka już 5 propozycji. Użytkownik musi je najpierw rozpatrzyć.",
    ]);
  });

  it("limit oczekujących rozdziela miejsca rundami: 9 agentów × 4 propozycje przy limicie 20, każdy blok ma co najmniej 2 zapisane", async () => {
    const maxPending = 20;
    let saved = 0;
    mocks.createProposal.mockReset();
    mocks.createProposal.mockImplementation(async (args: { change: Parameters<typeof okProposal>[0] }) => {
      if (saved >= maxPending) return { ok: false, error: "LIMIT" };
      saved += 1;
      return okProposal(args.change, saved);
    });
    const model = modelFor((block) => ({
      propozycje: [1, 2, 3, 4].map((n) => addFor(block, `Wpis ${n} ${block}`)),
      pytanie: null,
    }));

    const result = await consultBlockAgents(makeCtx(model, { maxPending, maxParallel: 9 }), { zadania: BLOCK_KEYS.map(task) });

    const counts = result.wyniki.map((r) => r.propozycje.length);
    expect(result.wyniki.map((r) => r.blockKey)).toEqual([...BLOCK_KEYS]);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(2);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(maxPending);
    // 20 = 9 + 9 + 2: trzecią propozycję dostają dwa pierwsze bloki w kolejności BLOCK_KEYS, ostatni blok nie jest pokrzywdzony.
    expect(counts).toEqual([3, 3, 2, 2, 2, 2, 2, 2, 2]);
    expect(result.wyniki[8].blockKey).toBe("cost_structure");
    expect(result.wyniki[8].propozycje).toHaveLength(2);
    expect(result.wyniki[8].odrzucone).toEqual([
      "Czeka już 20 propozycji. Użytkownik musi je najpierw rozpatrzyć.",
      "Czeka już 20 propozycji. Użytkownik musi je najpierw rozpatrzyć.",
    ]);
  });

  it("kolejność wywołań zapisu: rundy (1. propozycja każdego bloku, potem 2. itd.)", async () => {
    const model = modelFor((block) => ({ propozycje: [addFor(block, "A"), addFor(block, "B")], pytanie: null }));

    await consultBlockAgents(makeCtx(model, { maxParallel: 9 }), { zadania: [task("cost_structure"), task("channels"), task("key_resources")] });

    expect(mocks.createProposal.mock.calls.map((call) => `${call[0].change.blockKey}:${call[0].change.after}`)).toEqual([
      "channels:A",
      "key_resources:A",
      "cost_structure:A",
      "channels:B",
      "key_resources:B",
      "cost_structure:B",
    ]);
  });

  it("limit propozycji na agenta z konfiguracji: nadmiarowe są odrzucone", async () => {
    const model = modelFor(() => ({ propozycje: [addFor("channels", "A"), addFor("channels", "B"), addFor("channels", "C")], pytanie: null }));
    const ctx = makeCtx(model, { limits: { maxOutputTokens: 2000, maxProposalsPerAgent: 2 } });

    const result = await consultBlockAgents(ctx, { zadania: [task("channels")] });

    expect(result.wyniki[0].propozycje).toHaveLength(2);
    expect(result.wyniki[0].odrzucone).toEqual(["Przekroczono limit propozycji jednego agenta."]);
  });

  it("awaria jednego agenta (zły schemat) nie przerywa pozostałych; powód w odrzuconych tego bloku", async () => {
    const model = modelFor((block) => (block === "channels" ? { propozycje: "zepsute" } : { propozycje: [addFor(block)], pytanie: null }));

    const result = await consultBlockAgents(makeCtx(model), { zadania: [task("channels"), task("cost_structure")] });

    const channels = result.wyniki.find((r) => r.blockKey === "channels");
    const costs = result.wyniki.find((r) => r.blockKey === "cost_structure");
    expect(channels).toMatchObject({ propozycje: [], odrzucone: ["Agent bloku zwrócił odpowiedź w niepoprawnym formacie."] });
    expect(costs?.propozycje).toHaveLength(1);
    expect(mocks.logLlmCall).toHaveBeenCalledWith(expect.objectContaining({ operation: "multi_block_channels", status: "SCHEMA_ERROR" }));
  });

  it("gdy zawiodą wszyscy agenci, narzędzie nadal zwraca wynik (bez wyjątku)", async () => {
    const model = modelFor(() => ({ propozycje: "zepsute" }));

    const result = await consultBlockAgents(makeCtx(model), { zadania: [task("channels"), task("key_resources")] });

    expect(result.wyniki).toHaveLength(2);
    expect(result.wyniki.every((r) => r.propozycje.length === 0 && r.odrzucone.length === 1)).toBe(true);
  });

  it("błąd zapisu jednej propozycji nie przerywa pozostałych", async () => {
    mocks.createProposal.mockReset();
    mocks.createProposal.mockRejectedValueOnce(new Error("baza"));
    mocks.createProposal.mockImplementation(async (args: { change: Parameters<typeof okProposal>[0] }) => okProposal(args.change, 99));
    const model = modelFor(() => ({ propozycje: [addFor("channels", "A"), addFor("channels", "B")], pytanie: null }));

    const result = await consultBlockAgents(makeCtx(model), { zadania: [task("channels")] });

    expect(result.wyniki[0].odrzucone).toEqual(["Nie udało się zapisać propozycji."]);
    expect(result.wyniki[0].propozycje).toHaveLength(1);
  });

  it("wszystkie wiersze LlmCallLog agentów mają projectId i userId (koszt po projekcie, tokeny w limicie użytkownika)", async () => {
    const model = modelFor((block) => ({ propozycje: [addFor(block)], pytanie: null }));

    await consultBlockAgents(makeCtx(model), { zadania: BLOCK_KEYS.map(task) });

    expect(mocks.logLlmCall).toHaveBeenCalledTimes(BLOCK_KEYS.length);
    for (const [record] of mocks.logLlmCall.mock.calls) {
      expect(record).toMatchObject({ projectId: "p1", userId: "u1", status: "OK", promptVersion: "block-v1" });
      expect(record.operation).toMatch(/^multi_block_/);
      expect(record.usage.inputTokens).toBe(100);
    }
    expect(mocks.logLlmCall.mock.calls.map(([record]) => record.operation).sort()).toEqual(
      BLOCK_KEYS.map((key) => `multi_block_${key}`).sort(),
    );
  });

  it("przerwanie w trakcie konsultacji: żadne propozycje nie są zapisane (także od ukończonych agentów), wszystkie bloki dostają „Przerwano.”", async () => {
    const controller = new AbortController();
    const model = modelFor((block, abortSignal) => {
      if (block === "cost_structure") return { propozycje: [addFor(block)], pytanie: null };
      // channels wisi do przerwania (trwające wywołanie), key_resources nie zdąży wystartować (maxParallel 1).
      return new Promise((_resolve, reject) => {
        abortSignal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    });
    const ctx = makeCtx(model, { maxParallel: 1, abortSignal: controller.signal });

    const pending = consultBlockAgents(ctx, { zadania: [task("cost_structure"), task("channels"), task("key_resources")] });
    // Po zakończeniu cost_structure (log OK) przerywamy: channels trwa, key_resources czeka na wolny pas.
    await vi.waitFor(() =>
      expect(mocks.logLlmCall).toHaveBeenCalledWith(expect.objectContaining({ operation: "multi_block_cost_structure", status: "OK" })),
    );
    controller.abort();
    const result = await pending;

    expect(result.wyniki.map((r) => r.blockKey)).toEqual(["channels", "key_resources", "cost_structure"]);
    for (const wynik of result.wyniki) {
      expect(wynik).toEqual({ blockKey: wynik.blockKey, propozycje: [], odrzucone: ["Przerwano."], pytanie: null });
    }
    expect(mocks.createProposal).not.toHaveBeenCalled();
    expect(mocks.logLlmCall).toHaveBeenCalledWith(
      expect.objectContaining({ operation: "multi_block_channels", status: "ERROR", errorCode: "ABORTED", projectId: "p1", userId: "u1" }),
    );
    // Niestartowany agent nie wołał modelu i nie ma wiersza w logu.
    expect(mocks.logLlmCall).not.toHaveBeenCalledWith(expect.objectContaining({ operation: "multi_block_key_resources" }));
  });

  it("przerwanie po ukończeniu wszystkich agentów, przed zapisem: nic nie jest zapisane", async () => {
    const controller = new AbortController();
    const model = modelFor((block) => {
      controller.abort();
      return { propozycje: [addFor(block)], pytanie: null };
    });

    const result = await consultBlockAgents(makeCtx(model, { abortSignal: controller.signal }), { zadania: [task("channels")] });

    expect(result.wyniki).toEqual([{ blockKey: "channels", propozycje: [], odrzucone: ["Przerwano."], pytanie: null }]);
    expect(mocks.createProposal).not.toHaveBeenCalled();
  });

  it("odrzuca niepoprawne zadania (duplikat bloku) wyjątkiem, bez wywołań modelu", async () => {
    const model = modelFor(() => ({ propozycje: [], pytanie: null }));

    await expect(
      consultBlockAgents(makeCtx(model), { zadania: [task("channels"), task("channels")] }),
    ).rejects.toThrow("Niepoprawne zadania agentów");
    expect(model.doGenerateCalls).toHaveLength(0);
  });
});

describe("createConsultBlockAgentsTool", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("execute używa abortSignal z wywołania narzędzia (przerwany sygnał: agenci nie startują)", async () => {
    const model = modelFor(() => ({ propozycje: [], pytanie: null }));
    const tool = createConsultBlockAgentsTool(makeCtx(model));
    const controller = new AbortController();
    controller.abort();

    const result = await tool.execute!({ zadania: [task("channels")] }, {
      toolCallId: "c1",
      messages: [],
      abortSignal: controller.signal,
      context: undefined as never,
    });

    expect(result).toEqual({ wyniki: [{ blockKey: "channels", propozycje: [], odrzucone: ["Przerwano."], pytanie: null }] });
    expect(model.doGenerateCalls).toHaveLength(0);
  });
});

describe("buildRecentMessages", () => {
  it("składa tekst z części tekstowych i pomija wiadomości bez tekstu", () => {
    const messages = [
      { id: "1", role: "user", parts: [{ type: "text", text: "Cześć" }] },
      { id: "2", role: "assistant", parts: [{ type: "step-start" }] },
      { id: "3", role: "assistant", parts: [{ type: "text", text: "A" }, { type: "text", text: "B" }] },
    ] as unknown as ChatUIMessage[];

    expect(buildRecentMessages(messages)).toEqual([
      { role: "user", text: "Cześć" },
      { role: "assistant", text: "A\nB" },
    ]);
  });
});
