import { describe, expect, it, vi } from "vitest";
import { installConsoleRedaction, redactConsoleArgs, redactText } from "@/lib/eval/redact";

const env = { ANTHROPIC_API_KEY: "sk-ant-1234567890", DATABASE_URL: "postgresql://u:p@host/db", EVAL_USER_EMAIL: "ktos@example.com", LLM_MODEL: "gemini-3.8-flash", SHORT_KEY: "abc" };

describe("redact", () => {
  it("ukrywa wartości wrażliwych zmiennych (klucz, adres, e-mail), nie ruszając reszty ani krótkich wartości", () => {
    const text = redactText("klucz sk-ant-1234567890, baza postgresql://u:p@host/db, konto ktos@example.com, model gemini-3.8-flash, abc", env);

    expect(text).toBe("klucz [ukryte], baza [ukryte], konto [ukryte], model gemini-3.8-flash, abc");
  });

  it("argumenty konsoli: teksty i błędy są redagowane, obiekty bez zmian", () => {
    const object = { a: 1 };
    const [text, error, passed] = redactConsoleArgs(["sk-ant-1234567890", new Error("boom sk-ant-1234567890"), object], env);

    expect(text).toBe("[ukryte]");
    expect(String(error)).not.toContain("sk-ant-1234567890");
    expect(passed).toBe(object);
  });

  it("installConsoleRedaction: console.error i console.warn przechodzą przez redakcję", () => {
    const calls: unknown[][] = [];
    const target = { error: vi.fn((...args: unknown[]) => void calls.push(args)), warn: vi.fn((...args: unknown[]) => void calls.push(args)) };

    installConsoleRedaction(target as unknown as Console, env);
    target.error("[judge] błąd sk-ant-1234567890", "tekst");
    target.warn("ktos@example.com");

    expect(calls).toEqual([["[judge] błąd [ukryte]", "tekst"], ["[ukryte]"]]);
  });
});
