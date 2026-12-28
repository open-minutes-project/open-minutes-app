import type { RawPayload } from "@pma/source-sdk";
import { afterEach, beforeEach, expect, it } from "vitest";

import { loadRaw, storeRaw } from "./raw.ts";
import { runImport } from "./run.ts";
import { createHarness, DECEMBER, type Harness } from "./test-harness.ts";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

afterEach(async () => {
  await h.dispose();
});

it("stores a page read for several meetings once, with a row for each", async () => {
  const { runId } = await runImport(h.deps(), {
    sourceId: h.sourceId,
    trigger: "manual",
    range: DECEMBER,
  });
  const deps = h.deps();
  const before = await loadRaw(deps, runId);
  const run = { runId, sourceId: h.sourceId, stored: new Map() };
  const page: RawPayload = {
    url: "https://county.example.gov/list",
    mediaType: "text/html",
    body: "<table>every meeting</table>",
  };
  await storeRaw(deps, run, [page], "1");
  await storeRaw(deps, run, [page], "2");
  const rows = await h.db
    .selectFrom("raw_payload")
    .select(["r2_key", "ref"])
    .where("url", "=", page.url)
    .execute();
  expect(rows.map((r) => r.ref)).toEqual(["1", "2"]);
  expect(new Set(rows.map((r) => r.r2_key)).size).toBe(1);
  expect(await loadRaw(deps, runId)).toEqual([...before, page, page]);
});
