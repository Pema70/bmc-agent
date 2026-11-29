import { describe, expect, it } from "vitest";
import {
  CONSULT_CHOOSING_LABEL,
  blocksLabel,
  collectConsultProposals,
  consultIndicatorText,
  consultProgressLabel,
} from "@/lib/ui/consult-progress";

describe("blocksLabel (odmiana)", () => {
  it("1 blok, 2 do 4 bloki, 5 i więcej bloków", () => {
    expect(blocksLabel(1)).toBe("blok");
    for (const n of [2, 3, 4]) expect(blocksLabel(n)).toBe("bloki");
    for (const n of [5, 6, 7, 8, 9]) expect(blocksLabel(n)).toBe("bloków");
  });

  it("wyjątki 12 do 14 i dziesiątki: 12 bloków, 22 bloki, 25 bloków", () => {
    expect(blocksLabel(12)).toBe("bloków");
    expect(blocksLabel(14)).toBe("bloków");
    expect(blocksLabel(22)).toBe("bloki");
    expect(blocksLabel(25)).toBe("bloków");
  });
});

describe("tekst wskaźnika", () => {
  it("kompletne wywołanie: liczba z input.zadania z odmianą", () => {
    expect(consultProgressLabel(1)).toBe("Konsultuję agentów: 1 blok…");
    expect(consultProgressLabel(3)).toBe("Konsultuję agentów: 3 bloki…");
    expect(consultProgressLabel(9)).toBe("Konsultuję agentów: 9 bloków…");
    expect(consultIndicatorText("input-available", { zadania: [{ blockKey: "channels", brief: "x" }, { blockKey: "key_resources", brief: "y" }] })).toBe(
      "Konsultuję agentów: 2 bloki…",
    );
  });

  it("wywołanie w trakcie przygotowania albo bez zadań: neutralne „Wybieram agentów…”", () => {
    expect(consultIndicatorText("input-streaming", { zadania: [{ blockKey: "channels" }] })).toBe(CONSULT_CHOOSING_LABEL);
    expect(consultIndicatorText("input-available", undefined)).toBe(CONSULT_CHOOSING_LABEL);
    expect(consultIndicatorText("input-available", { zadania: [] })).toBe(CONSULT_CHOOSING_LABEL);
  });
});

describe("collectConsultProposals", () => {
  const view = (id: string, blockKey: "channels" | "key_resources") => ({ id, blockKey, operation: "add" as const, before: null, after: id, rationale: "x" });

  it("zbiera propozycje ze wszystkich bloków w kolejności wyniku", () => {
    const output = {
      wyniki: [
        { blockKey: "channels" as const, propozycje: [view("a", "channels"), view("b", "channels")], odrzucone: [], pytanie: null },
        { blockKey: "key_resources" as const, propozycje: [], odrzucone: ["Przerwano."], pytanie: "Jakie zasoby?" },
        { blockKey: "key_resources" as const, propozycje: [view("c", "key_resources")], odrzucone: [], pytanie: null },
      ],
    };

    expect(collectConsultProposals(output).map((p) => p.id)).toEqual(["a", "b", "c"]);
  });
});
