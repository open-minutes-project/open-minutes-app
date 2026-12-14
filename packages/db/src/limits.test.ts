import { describe, expect, it } from "vitest";

import { chunk, D1_MAX_PARAMETERS, insertChunks } from "./limits.ts";
import { countParameters } from "./testing.ts";

describe("chunk", () => {
  it("splits a list into runs of at most the size", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toStrictEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 2)).toStrictEqual([]);
  });
});

describe("insertChunks", () => {
  it("keeps each insert within D1's parameter limit", () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ a: i, b: i, c: i }));
    const runs = insertChunks(rows);
    expect(runs.flat()).toStrictEqual(rows);
    for (const run of runs) {
      expect(run.length * 3).toBeLessThanOrEqual(D1_MAX_PARAMETERS);
    }
  });
});

describe("countParameters", () => {
  it("counts placeholders outside quotes", () => {
    expect(
      countParameters(`select ? from "a?" where b = '?' and c in (?, ?)`),
    ).toBe(3);
  });
});
