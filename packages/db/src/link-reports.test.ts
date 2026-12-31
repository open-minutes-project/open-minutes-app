import type { CompiledQuery } from "kysely";
import { afterEach, beforeEach, expect, test } from "vitest";

import { MEETING, NOW, propose, type Accounts } from "./accounts.fixture.ts";
import {
  buildCorrectLink,
  buildDecision,
  buildSetRole,
  dueLinks,
  getReportableLink,
  isKnownRecordSite,
  listCorrections,
  listFieldProvenance,
  listProposals,
  recordLinkCheck,
  requestLinkCheck,
} from "./index.ts";
import {
  admin,
  AGENDA,
  openReports,
  report,
  RIGHT,
  VIDEO,
  WRONG,
} from "./link-reports.fixture.ts";

let world: Accounts;

beforeEach(async () => {
  world = await openReports();
});

afterEach(async () => {
  await world.testDb.dispose();
});

/**
 * Corrects a link in someone's name.
 * @param artifactId The record.
 * @param url Its right address.
 * @param proposalId The approved report, if any.
 * @returns The statements.
 */
async function correct(
  artifactId: string,
  url: string,
  proposalId?: string,
): Promise<CompiledQuery[]> {
  const statements = await buildCorrectLink(
    world.db,
    { artifactId, url, sameDocument: false },
    {
      actor: admin,
      proposal: proposalId ? { id: proposalId, proposedBy: "ruth" } : undefined,
      now: NOW,
    },
  );
  return statements!;
}

/**
 * Sends the reader's report and approves it.
 * @returns The report's ID.
 */
async function approveReport(): Promise<string> {
  const { db, run } = world;
  const id = await propose(world, "ruth", "link", report("ruth"));
  const [proposal] = await listProposals(db, { id });
  const decision = { actor: admin, note: null, now: NOW };
  await run([
    ...buildDecision(db, proposal!, { ...decision, status: "approved" }),
    ...(await correct(VIDEO, RIGHT, id)),
  ]);
  return id;
}

test("a correction gives the record its new address, locked, saying a reader did it", async () => {
  const { db } = world;
  await approveReport();
  expect(await getReportableLink(db, VIDEO)).toMatchObject({ url: RIGHT });
  const { extras } = await db
    .selectFrom("artifact")
    .select("extras")
    .where("id", "=", VIDEO)
    .executeTakeFirstOrThrow();
  expect(JSON.parse(extras)).toEqual({
    youtubeId: "bbbbbbbbbbb",
    granicus: { a: 1 },
  });
  expect(await listFieldProvenance(db, VIDEO)).toMatchObject([
    { field: "source_url", setBy: "user", setterId: "ruth", locked: true },
  ]);
});

test("the public is told the role someone had, whatever happens to their account", async () => {
  const { db, run } = world;
  const id = await approveReport();
  await run(
    buildSetRole(db, { id: "ruth", role: "reader" }, "contributor", admin, NOW),
  );
  await world.remove("ruth");
  const corrections = await listCorrections(db, MEETING);
  expect(corrections).toEqual([
    {
      kind: "link",
      field: "video",
      before: WRONG,
      after: RIGHT,
      by: "reader",
      note: null,
      evidenceUrl: null,
      at: NOW,
    },
  ]);
  expect((await listProposals(db, { id }))[0]?.reason).toBe("(removed)");
});

test("a correction shows even beside a version dated later, and only once", async () => {
  const url = "https://records.example.org/right.pdf";
  await world.run(await correct(AGENDA, url));
  expect(await getReportableLink(world.db, AGENDA)).toMatchObject({ url });
  expect(await correct(AGENDA, url)).toEqual([]);
  expect(await listCorrections(world.db, MEETING)).toMatchObject([
    { kind: "link", by: "admin" },
  ]);
});

test("a reported link is checked first, once", async () => {
  const { db } = world;
  const other = "https://a.example.org/never-checked.pdf";
  await db
    .insertInto("link_check")
    .values([
      { url: other, status: "unchecked" },
      { url: WRONG, status: "ok", checked_at: "2026-12-30T11:00:00.000Z" },
    ])
    .execute();
  await requestLinkCheck(db, WRONG, NOW);
  expect((await getReportableLink(db, VIDEO))?.check).toMatchObject({
    // What the page says about the link hasn't changed.
    checkedAt: "2026-12-30T11:00:00.000Z",
    waiting: true,
  });
  const before = "2026-12-23T12:00:00.000Z";
  expect(await dueLinks(db, before, 5)).toEqual([WRONG, other]);
  await recordLinkCheck(
    db,
    WRONG,
    { outcome: "ok", httpStatus: 200, finalUrl: null },
    NOW,
  );
  expect(await dueLinks(db, before, 5)).toEqual([other]);
});

test("a transcript shown on the page can't be reported", async () => {
  const { db } = world;
  await db
    .insertInto("transcript")
    .values({
      artifact_id: AGENDA,
      artifact_version_id: "artifact_version_01m9pc0000000000000000000a",
      segments: "[]",
    })
    .execute();
  expect(await getReportableLink(db, AGENDA)).toBeUndefined();
});

const sites: [string, boolean][] = [
  ["https://www.portland.gov/a.pdf", true],
  ["https://www.co.marion.or.us/a.pdf", true],
  ["https://clackamas.granicus.com/player/clip/1", true],
  ["https://youtu.be/bbbbbbbbbbb", true],
  // Linked already.
  ["https://records.example.org/other.pdf", true],
  ["https://records.example.org.evil.test/a.pdf", false],
  ["https://records.example.org:8443/a.pdf", false],
  ["https://notgranicus.com/a", false],
  ["https://portland.gov.example.com/a.pdf", false],
  // Anyone can register these.
  ["https://portland.us/a.pdf", false],
];

test("tells known record sites from unfamiliar ones", async () => {
  const found = await Promise.all(
    sites.map(async ([url]) => [url, await isKnownRecordSite(world.db, url)]),
  );
  expect(found).toEqual(sites);
});
