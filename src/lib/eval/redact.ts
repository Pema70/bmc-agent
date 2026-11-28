// Ukrywanie wartości wrażliwych zmiennych środowiska (klucze, adresy, hasła, e-maile) w tekście, zanim trafi do wyjścia skryptu.
const SENSITIVE_KEY = /KEY|URL|SECRET|PASSWORD|TOKEN|EMAIL/i;
const MIN_SECRET_LENGTH = 8;

export function redactText(text: string, env: Record<string, string | undefined>): string {
  let out = text;
  for (const [key, value] of Object.entries(env)) {
    if (value && value.length >= MIN_SECRET_LENGTH && SENSITIVE_KEY.test(key)) {
      out = out.split(value).join("[ukryte]");
    }
  }
  return out;
}

/** Argumenty `console.*`: teksty i błędy przechodzą przez `redactText`, reszta bez zmian. */
export function redactConsoleArgs(args: unknown[], env: Record<string, string | undefined>): unknown[] {
  return args.map((arg) => {
    if (typeof arg === "string") return redactText(arg, env);
    if (arg instanceof Error) return redactText(arg.stack ?? `${arg.name}: ${arg.message}`, env);
    return arg;
  });
}

/** Podmienia `console.error` i `console.warn`, żeby logi serwerowych modułów (np. operacji AI) też były redagowane. */
export function installConsoleRedaction(target: Pick<Console, "error" | "warn">, env: Record<string, string | undefined>): void {
  for (const method of ["error", "warn"] as const) {
    const original = target[method].bind(target);
    target[method] = (...args: unknown[]) => original(...redactConsoleArgs(args, env));
  }
}
