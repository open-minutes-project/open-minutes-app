// cspell:ignore Kánsas
import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";

import { buildSuspend } from "./accounts.ts";
import { directoryWords } from "./directory-text.ts";
import { findPlaces } from "./directory.ts";
import { countProposals, listProposals } from "./proposals.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";
import {
  buildTrackingDecision,
  requestTracking,
  submitReport,
} from "./tracking.ts";

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await createTestDatabase();
  const { db } = testDb;
  const entries = [
    [
      "210852",
      "NORTH CLACKAMAS SCH DIST 12",
      "or",
      "jurisdiction_01m9nvzyrnf25txmsddt6hycpa",
    ],
    ["186236", "CITY OF KANSAS CITY", "mo", null],
    ["999999", "KANSAS CITY PUBLIC LIBRARY", "ks", null],
  ] as const;
  await db
    .insertInto("jurisdiction_directory")
    .values(
      entries.map(([census_id, name, state, jurisdiction_id]) => ({
        census_id,
        name,
        state,
        jurisdiction_id,
        active: 1,
        kind: state === "or" ? ("school_district" as const) : ("city" as const),
        release: 2026,
        words: directoryWords(name),
      })),
    )
    .execute();
  await sql`INSERT INTO directory_search(directory_search) VALUES('rebuild')`.execute(
    db,
  );
});

afterAll(async () => {
  await testDb.dispose();
});

test("finds a district by its expanded name and shows one current place", async () => {
  const results = await findPlaces(testDb.db, {
    q: "North Clackamas School District",
  });
  expect(results.total).toBe(1);
  expect(results.rows[0]).toMatchObject({
    name: "North Clackamas School District",
    censusId: "210852",
    state: "or",
    tracking: 1,
  });
});

test("ranks exact names first and filters by state without losing local-only places", async () => {
  const results = await findPlaces(testDb.db, { q: "Kansas City Council" });
  expect(results.rows.map((r) => r.state)).toEqual(["mo", "ks"]);
  const ks = await findPlaces(testDb.db, { q: "Kánsas-city", state: "ks" });
  expect(ks.rows).toHaveLength(1);
  expect(ks.rows[0]).toMatchObject({ tracking: 0, jurisdictionId: null });
  const local = await findPlaces(testDb.db, {
    q: "water environment",
    state: "or",
  });
  expect(local.rows[0]?.name).toBe("Water Environment Services");
});

test("can leave out listings that have no local place", async () => {
  const { db } = testDb;
  const kansas = { q: "Kansas City", localOnly: true };
  expect((await findPlaces(db, kansas)).total).toBe(0);
  const local = await findPlaces(db, { localOnly: true });
  const { count } = await db
    .selectFrom("jurisdiction")
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow();
  expect(local.total).toBe(count);
  expect(local.rows.every((row) => row.jurisdictionId)).toBe(true);
});

test("a request is private, limited and idempotent and creates no source", async () => {
  const { db } = testDb;
  const now = "2026-12-23T10:30:00Z";
  await db
    .insertInto("auth_user")
    .values({
      id: "reader",
      name: "Reader",
      email: "reader@example.org",
      created_at: now,
      updated_at: now,
    })
    .execute();
  const sourceIds = () =>
    db.selectFrom("source").select(["id", "enabled"]).orderBy("id").execute();
  const before = await sourceIds();
  const input = {
    userId: "reader",
    census: "186236",
    body: "City Council",
    website: "",
    note: "",
    now,
    dailyLimit: 1,
  };
  expect(await requestTracking(db, { ...input, census: "210852" })).toBe(false);
  expect(await requestTracking(db, input)).toBe(true);
  expect(await requestTracking(db, { ...input, dailyLimit: 10 })).toBe(false);
  expect(await requestTracking(db, { ...input, census: "999999" })).toBe(false);
  expect(await countProposals(db, "reader", now, ["report"])).toEqual({
    recent: 1,
    pending: 1,
  });
  expect(await sourceIds()).toEqual(before);
  expect(
    (await findPlaces(db, { q: "Kansas City", state: "mo" })).rows[0],
  ).toMatchObject({ jurisdictionId: null, tracking: 0 });
});

test("deciding a place together keeps the reviewer note and other readers’ history private", async () => {
  const { db, d1 } = testDb;
  const now = "2026-12-23T11:00:00Z";
  const census = "999999";
  await twoRequests(census, now);
  const queued = await listProposals(db, { targetId: `census_${census}` });
  const changes = buildTrackingDecision(db, `census_${census}`, {
    status: "rejected",
    ids: queued.map((p) => p.id),
    actor: { id: "reviewer", role: "admin" },
    now,
    note: "No published records found.",
  });
  await d1.batch(changes.map((c) => d1.prepare(c.sql).bind(...c.parameters)));
  await d1.batch(changes.map((c) => d1.prepare(c.sql).bind(...c.parameters)));
  const decisions = await db
    .selectFrom("proposal")
    .select(["proposed_by", "status", "review_note"])
    .where("target_id", "=", `census_${census}`)
    .orderBy("proposed_by")
    .execute();
  expect(decisions).toEqual(
    ["first", "second"].map((proposed_by) => ({
      proposed_by,
      status: "rejected",
      review_note: "No published records found.",
    })),
  );
  expect(
    await db
      .selectFrom("audit_event")
      .select("proposal_id")
      .where("target_id", "=", `census_${census}`)
      .where("action", "=", "tracking.rejected")
      .orderBy("proposal_id")
      .execute(),
  ).toEqual(
    queued
      .map((p) => ({ proposal_id: p.id }))
      .toSorted((a, b) => a.proposal_id.localeCompare(b.proposal_id)),
  );
});

test("only an enabled source can make a linked place tracked", async () => {
  const { db } = testDb;
  const term = { q: "North Clackamas School District" };
  await db.updateTable("source").set({ enabled: 0 }).execute();
  const result = await findPlaces(db, term);
  expect(result.rows[0]).toMatchObject({
    tracking: 0,
    censusId: "210852",
    name: "North Clackamas School District",
  });
  expect(
    await requestTracking(db, {
      userId: "reader",
      census: "210852",
      now: "2026-12-23T11:00:00Z",
      body: "School Board",
      note: "",
      website: "",
      dailyLimit: 2,
    }),
  ).toBe(true);
});

/**
 * Make two pending requests and one reviewer.
 * @param census Target.
 * @param now Creation timestamp.
 * @returns Nothing.
 */
async function twoRequests(census: string, now: string): Promise<void> {
  const { db } = testDb;
  await db
    .insertInto("auth_user")
    .values(
      [
        ["first", "reader"],
        ["second", "reader"],
        ["reviewer", "admin"],
      ].map(([id, role]) => ({
        id: id!,
        name: id!,
        email: `${id}@example.org`,
        role: role!,
        created_at: now,
        updated_at: now,
      })),
    )
    .execute();
  await Promise.all(
    ["first", "second"].map(async (userId) => {
      const input = {
        census,
        userId,
        now,
        body: userId,
        website: "",
        note: "",
        dailyLimit: 2,
      };
      expect(await requestTracking(db, input)).toBe(true);
    }),
  );
}

test("problem reports and tracking requests share one atomic allowance", async () => {
  const { db } = testDb;
  const allowance = {
    userId: "reader",
    dailyLimit: 1,
    now: "2026-12-26T11:00:00Z",
  };
  const submissions = await Promise.all([
    submitReport(db, {
      ...allowance,
      targetId: "body_01m9nvzyrnf25txmsjrdjbrec4",
      note: "Correction",
    }),
    requestTracking(db, {
      ...allowance,
      census: "999999",
      body: "Board",
      website: "",
      note: "",
    }),
  ]);
  expect(submissions.filter(Boolean)).toHaveLength(1);
});

test("suspension audits each automatically rejected request with its own ID", async () => {
  const { db, d1 } = testDb;
  const now = "2026-12-27T11:00:00Z";
  const pending = await listProposals(db, {
    proposedBy: "reader",
    kind: "place",
    status: "pending",
  });
  expect(pending.length).toBeGreaterThan(0);
  const suspend = buildSuspend(
    db,
    "reader",
    "Test",
    { id: "reviewer", role: "admin" },
    now,
  );
  await d1.batch(suspend.map((s) => d1.prepare(s.sql).bind(...s.parameters)));
  const events = await db
    .selectFrom("audit_event")
    .selectAll()
    .where("action", "=", "tracking.rejected")
    .where("at", "=", now)
    .execute();
  expect(events.map((e) => e.proposal_id).toSorted()).toEqual(
    pending.map((p) => p.id).toSorted(),
  );
  for (const event of events) {
    expect(event.id).not.toBe(
      event.proposal_id!.replace("proposal_", "audit_event_"),
    );
    expect(event.actor_id).toBe("reviewer");
  }
});
