import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ConsultIndicator, TypingIndicator } from "@/components/chat/pending-indicators";
import { CONSULT_WAIT_HINT } from "@/lib/ui/consult-progress";

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8").replace(/\r\n/g, "\n");

describe("ConsultIndicator", () => {
  it("agenci pracują: tekst, stała informacja o czasie, ozdoby ukryte przed czytnikami", () => {
    const html = renderToStaticMarkup(<ConsultIndicator text="Konsultuję agentów: 3 bloki…" showHint />);

    expect(html).toContain("Konsultuję agentów: 3 bloki…");
    expect(html).toContain("Agenci pracują równolegle. To może potrwać do ok. minuty.");
    expect(CONSULT_WAIT_HINT).toBe("Agenci pracują równolegle. To może potrwać do ok. minuty.");
    expect(html.match(/consult-dot/g)).toHaveLength(3);
    expect(html).toContain("consult-shine");
    // Kropki i pasek są ozdobne: ukryte przed czytnikami (tekst i informacja zostają dostępne).
    expect(html.match(/aria-hidden="true"/g)?.length).toBe(2);
  });

  it("wybór agentów: bez informacji o czasie", () => {
    const html = renderToStaticMarkup(<ConsultIndicator text="Wybieram agentów…" showHint={false} />);

    expect(html).toContain("Wybieram agentów…");
    expect(html).not.toContain("To może potrwać");
  });

  it("tekst jest zwykłym tekstem (bez HTML)", () => {
    const html = renderToStaticMarkup(<ConsultIndicator text="<b>x</b>" showHint />);

    expect(html).not.toContain("<b>x</b>");
  });
});

describe("TypingIndicator", () => {
  it("kropki ozdobne i tekst stanu", () => {
    const html = renderToStaticMarkup(<TypingIndicator text="Agent pisze…" />);

    expect(html).toContain("Agent pisze…");
    expect(html.match(/consult-dot/g)).toHaveLength(3);
    expect(html).toContain('aria-hidden="true"');
  });
});

describe("animacje wskaźnika w globals.css", () => {
  it("koral (akcent) w kropkach, niebieski w odbłysku; animacje wyłączane przy prefers-reduced-motion", () => {
    expect(css).toMatch(/\.consult-dot\s*\{[^}]*background-color: var\(--accent-from\)[^}]*animation: consult-dot/);
    expect(css).toMatch(/\.consult-shine\s*\{[^}]*var\(--primary-from\)[^}]*animation: consult-shine/);

    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {\n  .consult-dot"));
    expect(reduced).toMatch(/\.consult-dot,\s*\.consult-shine\s*\{\s*animation: none;/);
  });
});
