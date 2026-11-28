import { z } from "zod";
import { BLOCK_KEYS, BlockKey } from "@/lib/schemas/bmc";
import { ProposalView, ProposeBlockChangeModelInput } from "@/lib/schemas/proposal";

export const MULTI_BRIEF_MAX_CHARS = 600;
export const MULTI_QUESTION_MAX_CHARS = 500;
/** Twardy górny limit propozycji jednego agenta blokowego (konfigurowalny limit w kroku 11-2 nie może go przekroczyć). */
export const MULTI_AGENT_MAX_PROPOSALS = 4;

/** Zadanie dla jednego agenta blokowego: blok i krótkie wskazówki orkiestratora (dane, nie polecenia). */
export const BlockAgentTask = z.object({
  blockKey: BlockKey.describe("Klucz bloku BMC, którym ma się zająć agent."),
  brief: z
    .string()
    .trim()
    .min(1)
    .max(MULTI_BRIEF_MAX_CHARS)
    .describe("Krótkie wskazówki dla agenta tego bloku po polsku: co wynika z rozmowy i czego dotyczy zmiana."),
});
export type BlockAgentTask = z.infer<typeof BlockAgentTask>;

/** Argumenty narzędzia `consult_block_agents`: od 1 do 9 zadań, każdy blok najwyżej raz. */
export const ConsultBlockAgentsInput = z.object({
  zadania: z
    .array(BlockAgentTask)
    .min(1)
    .max(BLOCK_KEYS.length)
    .refine((tasks) => new Set(tasks.map((task) => task.blockKey)).size === tasks.length, {
      error: "Każdy blok może wystąpić w zadaniach najwyżej raz.",
    }),
});
export type ConsultBlockAgentsInput = z.infer<typeof ConsultBlockAgentsInput>;

/** Wynik wywołania agenta blokowego (obiekt Zod, bez narzędzi). Agent proponuje wpisy wyłącznie dla swojego bloku. */
export const BlockAgentOutput = z.object({
  propozycje: z
    .array(ProposeBlockChangeModelInput)
    .max(MULTI_AGENT_MAX_PROPOSALS)
    .describe("Propozycje zmian wpisów w Twoim bloku; pusta lista, gdy nic nie wynika z rozmowy."),
  pytanie: z
    .string()
    .trim()
    .min(1)
    .max(MULTI_QUESTION_MAX_CHARS)
    .nullish()
    .describe("Jedno pytanie do użytkownika, gdy brakuje informacji potrzebnych w Twoim bloku; pomiń, gdy nie potrzeba."),
});
export type BlockAgentOutput = z.infer<typeof BlockAgentOutput>;

export const BlockAgentResult = z.object({
  blockKey: BlockKey,
  propozycje: z.array(ProposalView),
  /** Powody odrzuconych propozycji albo błędu agenta (tekst z serwera, bez szczegółów dostawcy). */
  odrzucone: z.array(z.string()),
  pytanie: z.string().nullable(),
});
export type BlockAgentResult = z.infer<typeof BlockAgentResult>;

export const ConsultBlockAgentsOutput = z.object({ wyniki: z.array(BlockAgentResult) });
export type ConsultBlockAgentsOutput = z.infer<typeof ConsultBlockAgentsOutput>;
