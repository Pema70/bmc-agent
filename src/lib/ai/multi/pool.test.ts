import { describe, expect, it } from "vitest";
import { runWithLimit } from "@/lib/ai/multi/pool";

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

describe("runWithLimit", () => {
  it("nie przekracza limitu współbieżności i zwraca wyniki w kolejności elementów", async () => {
    let active = 0;
    let maxActive = 0;
    const results = await runWithLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await tick();
      active -= 1;
      return n * 10;
    });

    expect(maxActive).toBe(3);
    expect(results).toEqual([10, 20, 30, 40, 50, 60, 70]);
  });

  it("limit większy niż liczba elementów i pusta lista", async () => {
    expect(await runWithLimit([1, 2], 9, async (n) => n)).toEqual([1, 2]);
    expect(await runWithLimit([], 3, async (n: number) => n)).toEqual([]);
  });

  it("kolejny element startuje, gdy któryś się skończy (nie falami)", async () => {
    const started: number[] = [];
    const release: Array<() => void> = [];
    const promise = runWithLimit([0, 1, 2], 2, (n) => {
      started.push(n);
      return new Promise<number>((resolve) => release.push(() => resolve(n)));
    });

    await tick();
    expect(started).toEqual([0, 1]);
    release[0]();
    await tick();
    expect(started).toEqual([0, 1, 2]);
    release[1]();
    release[2]();
    await expect(promise).resolves.toEqual([0, 1, 2]);
  });
});
