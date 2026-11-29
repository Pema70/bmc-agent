import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FormField } from "@/components/auth/form-field";

describe("FormField (dostępność po zmianie wyglądu)", () => {
  it("etykieta jest powiązana z polem, pole ma wysokość dotykową i pierścień fokusu", () => {
    const html = renderToStaticMarkup(<FormField label="E-mail" name="email" type="email" required />);

    expect(html).toContain('<label for="email"');
    expect(html).toContain('id="email"');
    expect(html).toContain("min-h-11");
    expect(html).toContain("focus:ring-2");
  });

  it("błąd jest opisem pola (aria-invalid, aria-describedby) i zwykłym tekstem", () => {
    const html = renderToStaticMarkup(<FormField label="Hasło" name="password" type="password" error="<b>Za krótkie</b>" />);

    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="password-error"');
    expect(html).toContain('id="password-error"');
    expect(html).not.toContain("<b>Za krótkie</b>");
    expect(html).toContain("&lt;b&gt;Za krótkie&lt;/b&gt;");
  });

  it("podpowiedź jest opisem pola, gdy nie ma błędu", () => {
    const html = renderToStaticMarkup(<FormField label="Nazwa" name="name" hint="Od 1 do 80 znaków." />);

    expect(html).toContain('aria-describedby="name-hint"');
    expect(html).toContain("Od 1 do 80 znaków.");
  });
});
