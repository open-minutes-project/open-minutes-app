import type { CompiledQuery } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  buildDecision,
  buildMeetingEdit,
  buildSetRole,
  buildSuspend,
  countPendingProposals,
  countProposals,
  createProposal,
  listAccounts,
  listCorrections,
  listFieldProvenance,
  listProposals,
  requestContributor,
  takeRateLimit,
  type Db,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;

const meeting = "meeting_01m9pc0000000000000000000a";
const admin = { id: "user-admin", role: "admin" };
const contributor = { id: "user-contributor", role: "contributor" };
const reader = { id: "user-reader", role: "reader" };
const now = "2026-12-13T12:00:00.000Z";

/**
 * Runs statements in one batch, as the web app does.
 * @param statements Compiled queries.
 * @returns Nothing.
 */
async function run(statements: readonly CompiledQuery[]): Promise<void> {
  await testDb.d1.batch(
    statements.map((s) =>
      testDb.d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  ({ db } = testDb);
  await db
    .insertInto("auth_user")
    .values(
      [admin, contributor, reader].map((u) => ({
        id: u.id,
        name: u.role,
        email: `${u.role}@example.org`,
        role: u.role,
        created_at: now,
        updated_at: now,
      })),
    )
    .execute();
  await db
    .insertInto("meeting")
    .values({
      id: meeting,
      title: "Regular Meeting",
      start_at: "2027-01-05T02:00:00Z",
      time_zone: "America/Los_Angeles",
      location: "City Hall",
    })
    .execute();
});

afterAll(async () => {
  await testDb.dispose();
});

describe("meeting edits", () => {
  test("an admin's edit changes, locks and records only changed fields", async () => {
    const statements = await buildMeetingEdit(
      db,
      meeting,
      { title: "Regular Meeting", location: "Library" },
      { actor: admin, note: "Moved", evidenceUrl: null, now },
    );
    await run(statements!);
    const row = await db
      .selectFrom("meeting")
      .select(["title", "location"])
      .where("id", "=", meeting)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ title: "Regular Meeting", location: "Library" });
    expect(await listFieldProvenance(db, meeting)).toEqual([
      expect.objectContaining({
        field: "location",
        setBy: "moderator",
        setterId: admin.id,
        locked: true,
      }),
    ]);
    expect(await listCorrections(db, meeting)).toEqual([
      {
        field: "location",
        before: "City Hall",
        after: "Library",
        by: "admin",
        note: "Moved",
        evidenceUrl: null,
        at: now,
      },
    ]);
  });

  test("an unknown meeting gives undefined; no change gives no statements", async () => {
    expect(
      await buildMeetingEdit(
        db,
        "meeting_01m9pc0000000000000000000z",
        {},
        {
          actor: admin,
          now,
        },
      ),
    ).toBeUndefined();
    expect(
      await buildMeetingEdit(
        db,
        meeting,
        { location: "Library" },
        {
          actor: admin,
          now,
        },
      ),
    ).toEqual([]);
  });

  test("a required field can't be cleared", async () => {
    await expect(
      buildMeetingEdit(db, meeting, { title: null }, { actor: admin, now }),
    ).rejects.toThrow(/required/u);
  });
});

describe("proposals", () => {
  test("approving applies the change as the proposer's, and closes it once", async () => {
    const id = await createProposal(db, {
      kind: "meeting",
      targetId: meeting,
      changes: { status: "cancelled" },
      base: { status: "scheduled" },
      reason: "The agenda page says cancelled",
      evidenceUrl: "https://example.gov/agenda",
      proposedBy: contributor.id,
      now,
    });
    expect(await countPendingProposals(db)).toBe(1);
    const [view] = await listProposals(db, { status: "pending" });
    expect(view).toMatchObject({
      id,
      changes: { status: "cancelled" },
      proposedBy: { id: contributor.id, role: "contributor" },
    });
    const edit = await buildMeetingEdit(db, meeting, view!.changes, {
      actor: admin,
      proposal: { id, proposedBy: contributor.id },
      note: view!.reason,
      evidenceUrl: view!.evidenceUrl,
      now,
    });
    await run([
      ...buildDecision(
        db,
        { id, targetId: meeting },
        {
          status: "approved",
          actor: admin,
          note: null,
          now,
        },
      ),
      ...edit!,
    ]);
    const provenance = await listFieldProvenance(db, meeting);
    expect(provenance.find((p) => p.field === "status")).toMatchObject({
      setBy: "user",
      setterId: contributor.id,
      locked: true,
    });
    expect((await listCorrections(db, meeting))[0]).toMatchObject({
      field: "status",
      after: "cancelled",
      by: "contributor",
    });
    // A second decision matches nothing.
    await run(
      buildDecision(
        db,
        { id, targetId: meeting },
        {
          status: "rejected",
          actor: admin,
          note: "late",
          now,
        },
      ),
    );
    expect((await listProposals(db, { id }))[0]?.status).toBe("approved");
  });

  test("audit events can't be changed or deleted", async () => {
    await expect(db.deleteFrom("audit_event").execute()).rejects.toThrow(
      /append-only/u,
    );
    await expect(
      db.updateTable("audit_event").set({ note: "x" }).execute(),
    ).rejects.toThrow(/append-only/u);
  });

  test("counts recent and pending proposals per person", async () => {
    await createProposal(db, {
      kind: "report",
      targetId: meeting,
      changes: {},
      base: {},
      reason: "Wrong video",
      evidenceUrl: null,
      proposedBy: reader.id,
      now,
    });
    expect(
      await countProposals(db, reader.id, "2026-12-13T00:00:00Z", ["report"]),
    ).toEqual({ recent: 1, pending: 1 });
    expect(
      await countProposals(db, reader.id, "2026-12-14T00:00:00Z", ["meeting"]),
    ).toEqual({ recent: 0, pending: 0 });
  });
});

describe("accounts", () => {
  test("a request, then a grant, makes a contributor and clears the request", async () => {
    await requestContributor(db, reader.id, "I go to every meeting", now);
    let [first] = await listAccounts(db);
    expect(first).toMatchObject({
      id: reader.id,
      contributorRequest: "I go to every meeting",
    });
    await run(
      buildSetRole(
        db,
        { id: reader.id, role: "reader" },
        "contributor",
        admin,
        now,
      ),
    );
    [first] = await listAccounts(db, reader.id);
    expect(first).toMatchObject({
      role: "contributor",
      contributorRequest: null,
    });
  });

  test("an admin's role can't be changed from the people page", async () => {
    await run(buildSetRole(db, admin, "reader", admin, now));
    expect((await listAccounts(db, admin.id))[0]?.role).toBe("admin");
  });

  test("suspending rejects pending proposals and ends sessions", async () => {
    await run(buildSuspend(db, reader.id, "Spam", admin, now));
    const [account] = await listAccounts(db, reader.id);
    expect(account?.suspendedAt).toBe(now);
    expect(
      (await listProposals(db, { proposedBy: reader.id })).map((p) => p.status),
    ).toEqual(["rejected"]);
  });
});

describe("rate limits", () => {
  test("allows max uses per window, then refuses until it passes", async () => {
    const limit = { windowMs: 60_000, max: 2 };
    const t0 = new Date("2026-12-13T12:00:00Z");
    const t1 = new Date("2026-12-13T12:00:30Z");
    const t2 = new Date("2026-12-13T12:01:01Z");
    expect(await takeRateLimit(db, "k", { ...limit, now: t0 })).toBe(true);
    expect(await takeRateLimit(db, "k", { ...limit, now: t1 })).toBe(true);
    expect(await takeRateLimit(db, "k", { ...limit, now: t1 })).toBe(false);
    expect(await takeRateLimit(db, "k", { ...limit, now: t2 })).toBe(true);
  });
});
