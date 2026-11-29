import type { ConsultBlockAgentsOutput } from "@/lib/schemas/multi";
import type { ProposalView } from "@/lib/schemas/proposal";

/** Odmiana słowa „blok” po liczebniku: 1 blok, 2 do 4 bloki, 5 i więcej bloków (także 12 do 14 oraz 22 do 24 itd.). */
export function blocksLabel(count: number): string {
  const lastTwo = count % 100;
  const last = count % 10;
  if (count === 1) return "blok";
  if (last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14)) return "bloki";
  return "bloków";
}

export const CONSULT_CHOOSING_LABEL = "Wybieram agentów…";

/** Stała informacja pod wskaźnikiem, gdy agenci pracują (przy gemini-3.8-flash trwa to 30 do 70 s). */
export const CONSULT_WAIT_HINT = "Agenci pracują równolegle. To może potrwać do ok. minuty.";

/** Tekst wskaźnika postępu, gdy wywołanie `consult_block_agents` jest kompletne, a agenci pracują. */
export function consultProgressLabel(blockCount: number): string {
  return `Konsultuję agentów: ${blockCount} ${blocksLabel(blockCount)}…`;
}

/** Tekst wskaźnika dla części narzędzia przed wynikiem: `input-streaming` to wybór agentów, pozostałe stany to praca agentów (liczba z `input.zadania`). */
export function consultIndicatorText(state: string, input: unknown): string {
  if (state === "input-streaming") return CONSULT_CHOOSING_LABEL;
  const tasks = typeof input === "object" && input !== null ? Reflect.get(input, "zadania") : undefined;
  return Array.isArray(tasks) && tasks.length > 0 ? consultProgressLabel(tasks.length) : CONSULT_CHOOSING_LABEL;
}

/** Propozycje ze wszystkich bloków wyniku `consult_block_agents` (kolejność jak w wyniku). */
export function collectConsultProposals(output: ConsultBlockAgentsOutput): ProposalView[] {
  return output.wyniki.flatMap((wynik) => wynik.propozycje);
}
