import { CONSULT_WAIT_HINT } from "@/lib/ui/consult-progress";

/**
 * Wskaźniki oczekiwania w czacie (tylko wygląd, bez logiki). Animacje (`consult-dot`, `consult-shine` w globals.css) są
 * ozdobne i ukryte przed czytnikami (`aria-hidden`); przy `prefers-reduced-motion` zostaje statyczny wygląd. Tekst leży
 * w obszarze `aria-live` listy wiadomości, więc czytnik odczytuje go raz, bez powtarzania przy każdej klatce animacji.
 */

function Dots() {
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center gap-1">
      <span className="consult-dot" />
      <span className="consult-dot" />
      <span className="consult-dot" />
    </span>
  );
}

/** „Agent pisze…” i podobne krótkie stany: kropki i tekst. */
export function TypingIndicator({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted">
      <Dots />
      <p>{text}</p>
    </div>
  );
}

/**
 * Wskaźnik konsultacji agentów blokowych (`consult_block_agents`): kropki w kolorze akcentu, pasek z przesuwającym się
 * odblaskiem i, gdy agenci już pracują (`showHint`), stała informacja o czasie oczekiwania (przy gemini-3.8-flash 30 do 70 s).
 */
export function ConsultIndicator({ text, showHint }: { text: string; showHint: boolean }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-l-4 border-border border-l-primary-from bg-tint px-3 py-2.5">
      <div className="flex items-center gap-2.5">
        <Dots />
        <p className="font-bold">{text}</p>
      </div>
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full border border-border bg-surface">
        <span className="consult-shine" />
      </div>
      {showHint ? <p className="text-xs text-muted">{CONSULT_WAIT_HINT}</p> : null}
    </div>
  );
}
