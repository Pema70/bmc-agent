import { NoObjectGeneratedError, TypeValidationError } from "ai";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { describeSchemaFailure } from "@/lib/ai/object-error-diagnostics";
import { EvaluationOutput } from "@/lib/schemas/evaluation";

function zodError(value: unknown): z.ZodError {
  const parsed = EvaluationOutput.safeParse(value);
  if (parsed.success) throw new Error("oczekiwano błędu walidacji");
  return parsed.error;
}

const criterion = { score: 7, justification: "ok" };
const valid = { coherence: criterion, risk_resilience: criterion, feasibility: criterion, innovation: criterion };

describe("describeSchemaFailure", () => {
  it("uzasadnienie dłuższe niż limit: ścieżka pola, kod i reguła, bez treści uzasadnienia", () => {
    const secret = "TAJNA-TRESC-ODPOWIEDZI ".repeat(40);
    const text = describeSchemaFailure(zodError({ ...valid, feasibility: { score: 7, justification: secret } }));

    expect(text).toContain("feasibility.justification");
    expect(text).toContain("too_big");
    expect(text).toContain("600");
    expect(text).not.toContain("TAJNA");
  });

  it("zła ocena i brakujące pole: osobne wpisy ze ścieżkami", () => {
    const text = describeSchemaFailure(zodError({ ...valid, coherence: { score: 11, justification: "ok" }, innovation: undefined }));

    expect(text).toContain("coherence.score");
    expect(text).toContain("innovation");
  });

  it("nieznany klucz: tylko kod reguły, bez nazw pól z odpowiedzi modelu", () => {
    const text = describeSchemaFailure(zodError({ ...valid, wymyslonePoleModelu: 1 }));

    expect(text).toContain("unrecognized_keys");
    expect(text).not.toContain("wymyslonePoleModelu");
  });

  it("przyczyna w łańcuchu (NoObjectGeneratedError z TypeValidationError): znajduje błąd Zod", () => {
    const cause = new TypeValidationError({ value: valid, cause: zodError({ ...valid, innovation: { score: 0, justification: "ok" } }) });
    const error = new NoObjectGeneratedError({ message: "TREŚĆ-MODELU", text: "TREŚĆ-MODELU", response: {} as never, usage: {} as never, finishReason: "stop", cause });

    const text = describeSchemaFailure(error);

    expect(text).toContain("innovation.score");
    expect(text).not.toContain("TREŚĆ-MODELU");
  });

  it("niepoprawny JSON (bez listy błędów): tylko nazwa przyczyny, treść pominięta", () => {
    const cause = new Error("JSON parsing failed: Text: TREŚĆ-MODELU");
    cause.name = "AI_JSONParseError";
    const text = describeSchemaFailure(new NoObjectGeneratedError({ message: "m", text: "TREŚĆ-MODELU", response: {} as never, usage: {} as never, finishReason: "stop", cause }));

    expect(text).toContain("AI_JSONParseError");
    expect(text).not.toContain("TREŚĆ-MODELU");
  });

  it("brak przyczyny: komunikat zastępczy", () => {
    expect(describeSchemaFailure(new Error("x"))).toContain("brak przyczyny");
  });
});
