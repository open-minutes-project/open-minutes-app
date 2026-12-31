import {
  buildCorrectLink,
  getReportableLink,
  listFieldProvenance,
} from "@pma/db";
import { afterEach, beforeEach, expect, it } from "vitest";

import { runImport } from "./run.ts";
import { createHarness, DECEMBER, type Harness } from "./test-harness.ts";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

afterEach(async () => {
  await h.dispose();
});

/**
 * Runs a manual import of December.
 * @returns The run's summary.
 */
async function importDecember() {
  const run = { sourceId: h.sourceId, trigger: "manual" as const };
  return await runImport(h.deps(), { ...run, range: DECEMBER });
}

const right = "https://meetings.example.gov/files/the-right-agenda.pdf";

/**
 * The agendas of meeting 101, each at its current address.
 * @returns Their IDs and addresses.
 */
async function agendas() {
  const rows = await h.db
    .selectFrom("artifact as a")
    .innerJoin("meeting as m", "m.id", "a.meeting_id")
    .select("a.id")
    .where("m.source_ref", "=", "101")
    .where("a.type", "=", "agenda")
    .orderBy("a.id")
    .execute();
  return await Promise.all(
    rows.map(async ({ id }) => ({
      id,
      url: (await getReportableLink(h.db, id))!.url,
    })),
  );
}

it("a corrected link survives the next imports, which hold the publisher's for review", async () => {
  await importDecember();
  const [agenda, ...others] = await agendas();
  const statements = await buildCorrectLink(
    h.db,
    { artifactId: agenda!.id, url: right, sameDocument: false },
    { actor: { id: "admin", role: "admin" }, now: new Date().toISOString() },
  );
  // Without the audit event, which needs an account.
  for (const s of statements!.slice(0, -1)) {
    // oxlint-disable-next-line no-await-in-loop -- in order
    await h.db.executeQuery(s);
  }
  await importDecember();
  await importDecember();
  expect(await agendas()).toEqual([{ id: agenda!.id, url: right }, ...others]);
  const provenance = await listFieldProvenance(h.db, agenda!.id);
  expect(provenance).toMatchObject([
    { field: "source_url", locked: true, pendingValue: agenda!.url },
  ]);
});
