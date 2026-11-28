/**
 * Uruchamia `worker` dla każdego elementu, najwyżej `limit` naraz; kolejny startuje, gdy któryś się skończy.
 * Wyniki są w kolejności elementów (nie kolejności zakończenia). `worker` nie powinien rzucać wyjątków:
 * pierwszy wyjątek przerwałby pobieranie kolejnych elementów i odrzucił wynik.
 */
export async function runWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  async function lane(): Promise<void> {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  }

  const lanes = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: lanes }, () => lane()));
  return results;
}
