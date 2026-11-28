import { describe, expect, it } from "vitest";
import { loadAgentMode, loadAiLimits, loadMultiLimits } from "@/lib/ai/config";

describe("loadMultiLimits", () => {
  it("wartości domyślne: 3 równolegle, 4 propozycje", () => {
    expect(loadMultiLimits({})).toEqual({ maxParallel: 3, maxProposalsPerAgent: 4 });
    expect(loadMultiLimits({ MULTI_MAX_PARALLEL: "", MULTI_AGENT_MAX_PROPOSALS: "" })).toEqual({ maxParallel: 3, maxProposalsPerAgent: 4 });
  });

  it("nadpisuje wartości z env w dozwolonych granicach", () => {
    expect(loadMultiLimits({ MULTI_MAX_PARALLEL: "9", MULTI_AGENT_MAX_PROPOSALS: "2" })).toEqual({ maxParallel: 9, maxProposalsPerAgent: 2 });
  });

  it("odrzuca wartości poza granicami (propozycje najwyżej 4, równolegle 1 do 9)", () => {
    expect(() => loadMultiLimits({ MULTI_AGENT_MAX_PROPOSALS: "5" })).toThrow("trybu multi");
    expect(() => loadMultiLimits({ MULTI_MAX_PARALLEL: "0" })).toThrow("trybu multi");
    expect(() => loadMultiLimits({ MULTI_MAX_PARALLEL: "10" })).toThrow("trybu multi");
  });
});

describe("loadAgentMode", () => {
  it("domyślnie single (brak i pusta wartość)", () => {
    expect(loadAgentMode({})).toBe("single");
    expect(loadAgentMode({ AGENT_MODE: "" })).toBe("single");
  });

  it("przyjmuje single i multi", () => {
    expect(loadAgentMode({ AGENT_MODE: "single" })).toBe("single");
    expect(loadAgentMode({ AGENT_MODE: "multi" })).toBe("multi");
  });

  it("zła wartość to jawny błąd konfiguracji", () => {
    expect(() => loadAgentMode({ AGENT_MODE: "Multi" })).toThrow("AGENT_MODE");
    expect(() => loadAgentMode({ AGENT_MODE: "wiele" })).toThrow("AGENT_MODE");
  });
});

describe("loadAiLimits", () => {
  it("zwraca wartości domyślne, w tym MAX_STEPS=3", () => {
    expect(loadAiLimits({})).toEqual({
      maxSteps: 3,
      maxRequestsPerHour: 30,
      maxTokensPerDay: 200_000,
      maxOutputTokens: 2000,
      maxMessageChars: 4000,
      historyLimit: 30,
      maxPendingProposals: 20,
      maxVariantsPerProject: 10,
      maxOutputTokensLong: 12_000,
    });
  });

  it("LLM_REASONING: brak, pusta wartość i provider-default to brak ustawienia; poprawne poziomy przechodzą; reszta to błąd", () => {
    expect(loadAiLimits({}).reasoning).toBeUndefined();
    expect(loadAiLimits({ LLM_REASONING: "" }).reasoning).toBeUndefined();
    expect(loadAiLimits({ LLM_REASONING: "provider-default" }).reasoning).toBeUndefined();
    for (const level of ["none", "minimal", "low", "medium", "high", "xhigh", "max"]) {
      expect(loadAiLimits({ LLM_REASONING: level }).reasoning).toBe(level);
    }
    expect(() => loadAiLimits({ LLM_REASONING: "bardzo-mocno" })).toThrow("limitów AI");
  });

  it("nadpisuje wartości z env", () => {
    const limits = loadAiLimits({ MAX_STEPS: "5", CHAT_MAX_REQUESTS_PER_HOUR: "10" });
    expect(limits.maxSteps).toBe(5);
    expect(limits.maxRequestsPerHour).toBe(10);
  });

  it("traktuje pustą zmienną jak brak", () => {
    expect(loadAiLimits({ MAX_STEPS: "" }).maxSteps).toBe(3);
  });

  it("rzuca jawny błąd dla niepoprawnych wartości", () => {
    expect(() => loadAiLimits({ MAX_STEPS: "abc" })).toThrow("limitów AI");
    expect(() => loadAiLimits({ MAX_STEPS: "0" })).toThrow("limitów AI");
    expect(() => loadAiLimits({ CHAT_HISTORY_LIMIT: "1.5" })).toThrow("limitów AI");
  });
});
