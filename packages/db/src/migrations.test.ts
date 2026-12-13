import { readdir } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

/** The original numbered files, or a UTC timestamp; anything else is misnamed. */
const NAME = /^(?:00(?:0[1-9]|1[0-7])|20\d{12})_[a-z0-9_]+\.sql$/u;

describe("migration file names", () => {
  test("are the original 0001–0017 files or UTC timestamps", async () => {
    const files = await readdir(join(import.meta.dirname, "..", "migrations"));
    const misnamed = files.filter((f) => !NAME.test(f));
    expect(misnamed).toStrictEqual([]);
  });
});
