import { describe, expect, it } from "vitest";
import { safeValidateUIMessages } from "ai";
import { chatValidationTools } from "@/lib/schemas/chat";
import { BLOCK_KEYS } from "@/lib/schemas/bmc";
import {
  BlockAgentOutput,
  ConsultBlockAgentsInput,
  ConsultBlockAgentsOutput,
  MULTI_AGENT_MAX_PROPOSALS,
  MULTI_BRIEF_MAX_CHARS,
} from "@/lib/schemas/multi";

const add = { blockKey: "channels", operation: "add", after: "Sklep internetowy", rationale: "Z rozmowy." };

describe("ConsultBlockAgentsInput", () => {
  it("przyjmuje 1 do 9 zadań z unikalnymi blokami", () => {
    expect(ConsultBlockAgentsInput.safeParse({ zadania: [{ blockKey: "channels", brief: "Sprzedaż online." }] }).success).toBe(true);
    const all = BLOCK_KEYS.map((blockKey) => ({ blockKey, brief: "x" }));
    expect(ConsultBlockAgentsInput.safeParse({ zadania: all }).success).toBe(true);
  });

  it("odrzuca pustą listę, duplikaty bloków, nieznany blok i za długi brief", () => {
    expect(ConsultBlockAgentsInput.safeParse({ zadania: [] }).success).toBe(false);
    const dup = [
      { blockKey: "channels", brief: "a" },
      { blockKey: "channels", brief: "b" },
    ];
    expect(ConsultBlockAgentsInput.safeParse({ zadania: dup }).success).toBe(false);
    expect(ConsultBlockAgentsInput.safeParse({ zadania: [{ blockKey: "inne", brief: "a" }] }).success).toBe(false);
    const long = [{ blockKey: "channels", brief: "a".repeat(MULTI_BRIEF_MAX_CHARS + 1) }];
    expect(ConsultBlockAgentsInput.safeParse({ zadania: long }).success).toBe(false);
  });
});

describe("BlockAgentOutput", () => {
  it("przyjmuje propozycje i pytanie (pytanie opcjonalne)", () => {
    expect(BlockAgentOutput.safeParse({ propozycje: [add] }).success).toBe(true);
    expect(BlockAgentOutput.safeParse({ propozycje: [], pytanie: "Kim są klienci?" }).success).toBe(true);
  });

  it("odrzuca niepoprawną kombinację operacji i za dużo propozycji", () => {
    expect(BlockAgentOutput.safeParse({ propozycje: [{ ...add, operation: "edit" }] }).success).toBe(false);
    expect(BlockAgentOutput.safeParse({ propozycje: Array(MULTI_AGENT_MAX_PROPOSALS + 1).fill(add) }).success).toBe(false);
  });
});

describe("historia z częścią consult_block_agents", () => {
  const output = {
    wyniki: [
      {
        blockKey: "channels",
        propozycje: [{ id: "p1", blockKey: "channels", operation: "add", before: null, after: "Sklep", rationale: "Z rozmowy." }],
        odrzucone: ["Duplikat."],
        pytanie: null,
      },
    ],
  };

  const validate = (toolOutput: unknown) =>
    safeValidateUIMessages({
      messages: [
        {
          id: "m1",
          role: "assistant" as const,
          parts: [
            {
              type: "tool-consult_block_agents",
              toolCallId: "c1",
              state: "output-available",
              input: { zadania: [{ blockKey: "channels", brief: "Sprzedaż online." }] },
              output: toolOutput,
            },
          ],
        },
      ],
      tools: chatValidationTools as never,
    });

  it("wynik narzędzia zgodny ze schematem", () => {
    expect(ConsultBlockAgentsOutput.safeParse(output).success).toBe(true);
  });

  it("wiadomość z tą częścią przechodzi walidację historii", async () => {
    expect((await validate(output)).success).toBe(true);
  });

  it("odrzuca wynik niezgodny ze schematem", async () => {
    expect((await validate({ wyniki: [{ blockKey: "channels" }] })).success).toBe(false);
  });
});
