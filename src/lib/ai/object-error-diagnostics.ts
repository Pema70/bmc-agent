// Opis błędu „odpowiedź modelu niezgodna ze schematem” do logu serwera i skryptu ewaluacji. Zawiera wyłącznie ścieżkę pola,
// kod reguły i komunikat reguły ze schematu (nasze teksty albo domyślne komunikaty Zod). Nigdy nie zawiera treści odpowiedzi
// modelu ani promptu: `error.message` i `error.text` z SDK potrafią je zawierać (np. przy niepoprawnym JSON), więc nie są używane.
const MAX_CAUSE_DEPTH = 4;
const MAX_ISSUES = 5;
const MAX_MESSAGE_LENGTH = 160;

type IssueLike = { path?: unknown; code?: unknown; message?: unknown };

function findIssues(error: unknown): IssueLike[] | null {
  let current: unknown = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current && typeof current === "object"; depth += 1) {
    const issues = (current as { issues?: unknown }).issues;
    if (Array.isArray(issues)) return issues as IssueLike[];
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

function causeName(error: unknown): string {
  const cause = error && typeof error === "object" ? (error as { cause?: unknown }).cause : undefined;
  return cause instanceof Error ? cause.name : "brak przyczyny";
}

function formatPath(path: unknown): string {
  if (!Array.isArray(path) || path.length === 0) return "(korzeń)";
  return path.map((part) => (typeof part === "number" || typeof part === "string" ? String(part) : "?")).join(".");
}

export function describeSchemaFailure(error: unknown): string {
  const issues = findIssues(error);
  if (!issues || issues.length === 0) {
    return `bez listy błędów walidacji (przyczyna: ${causeName(error)}; treść odpowiedzi pominięta)`;
  }
  const shown = issues.slice(0, MAX_ISSUES).map((issue) => {
    const code = typeof issue.code === "string" ? issue.code : "?";
    // Dla nieznanych kluczy komunikat Zod wymienia nazwy pól z odpowiedzi modelu, więc zostaje sam kod reguły.
    const message =
      code === "unrecognized_keys" || typeof issue.message !== "string" ? "" : `: ${issue.message.slice(0, MAX_MESSAGE_LENGTH)}`;
    return `${formatPath(issue.path)} [${code}]${message}`;
  });
  const more = issues.length > MAX_ISSUES ? `; i ${issues.length - MAX_ISSUES} kolejnych` : "";
  return `${shown.join("; ")}${more}`;
}
