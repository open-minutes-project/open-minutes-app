import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";

import { ACCOUNT_DATA } from "./account-data.ts";
import {
  addAccount,
  BODY,
  MEETING,
  NOW,
  openAccounts,
  propose,
  type Accounts,
} from "./accounts.fixture.ts";
import {
  addFavorite,
  buildDecision,
  buildMeetingEdit,
  exportAccount,
  findRestoredAccounts,
  listAccounts,
  listCorrections,
  listProposals,
  purgeSignInLeftovers,
  requestContributor,
  requestTracking,
} from "./index.ts";

const admin = { id: "admin", role: "admin" };

let world: Accounts;

beforeAll(async () => {
  world = await openAccounts();
  await addAccount(world, "admin", "admin");
});

afterAll(async () => {
  await world.testDb.dispose();
});

/**
 * Counts the rows that name an account, by inventory entry.
 * @param id The account.
 * @returns The entries with rows, as `table.column: count`.
 */
async function rowsNaming(id: string): Promise<string[]> {
  const counts = await Promise.all(
    ACCOUNT_DATA.map(async ({ table, column }) => {
      const { rows } = await sql<{ n: number }>`
        SELECT count(*) AS n FROM ${sql.table(table)} WHERE ${sql.ref(column)} = ${id}
      `.execute(world.db);
      return { name: `${table}.${column}`, n: Number(rows[0]?.n) };
    }),
  );
  return counts.filter((c) => c.n > 0).map((c) => `${c.name}: ${c.n}`);
}

/**
 * Reads an account's row.
 * @param id The account.
 * @returns The row, if it's still there.
 */
async function row(id: string) {
  return await world.db
    .selectFrom("auth_user")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();
}

/**
 * Asks for a public body to be tracked.
 * @param userId Who.
 * @returns Nothing.
 */
async function askForTracking(userId: string): Promise<void> {
  const asked = await requestTracking(world.db, {
    userId,
    census: "186236",
    body: "My board",
    website: "",
    note: "My words",
    now: NOW,
    dailyLimit: 10,
  });
  expect(asked).toBe(true);
}

test("an account with nothing to its name leaves only its ID", async () => {
  await addAccount(world, "quiet");
  await requestContributor(world.db, "quiet", "I'd like to help.", NOW);
  await addFavorite(world.db, "quiet", BODY);
  expect(await rowsNaming("quiet")).toHaveLength(5);
  await world.remove("quiet");
  expect(await rowsNaming("quiet")).toEqual([]);
  expect(await row("quiet")).toBeUndefined();
  const listed = await world.db
    .selectFrom("account_deletion")
    .selectAll()
    .where("account_id", "=", "quiet")
    .execute();
  expect(listed).toEqual([{ account_id: "quiet", deleted_at: NOW }]);
});

test("a published correction stays and reads the same", async () => {
  const { db } = world;
  await addAccount(world, "helper", "contributor");
  const changes = { location: "Library" };
  const id = await propose(world, "helper", "meeting", {
    changes,
    reason: "See the notice.",
  });
  await world.run([
    ...buildDecision(
      db,
      { id, targetId: MEETING },
      { status: "approved", actor: admin, note: null, now: NOW },
    ),
    ...(await buildMeetingEdit(db, MEETING, changes, {
      actor: admin,
      proposal: { id, proposedBy: "helper" },
      note: "See the notice.",
      evidenceUrl: null,
      now: NOW,
    }))!,
  ]);
  const before = await listCorrections(db, MEETING);
  expect(before).toHaveLength(1);

  await world.remove("helper");
  expect(await listCorrections(db, MEETING)).toEqual(before);
  expect(await row("helper")).toMatchObject({
    name: "Deleted account",
    role: "reader",
    contributor_request: null,
    deleted_at: NOW,
  });
  expect((await row("helper"))?.email).toMatch(/\.placeholder\.invalid$/u);
  const [proposal] = await listProposals(db, { id });
  expect(proposal).toMatchObject({ changes, reason: "See the notice." });
  expect(await rowsNaming("helper")).toEqual([
    "proposal.proposed_by: 1",
    "audit_event.actor_id: 1",
    "field_provenance.setter_id: 1",
  ]);
});

test("unpublished suggestions are withdrawn and lose their wording", async () => {
  const { db } = world;
  await addAccount(world, "hopeful", "contributor");
  const words = { changes: { location: "My house" }, reason: "My words" };
  await propose(world, "hopeful", "meeting", words);
  await propose(world, "hopeful", "report", words);
  const rejected = await propose(world, "hopeful", "record", words);
  await askForTracking("hopeful");
  await world.run(
    buildDecision(
      db,
      { id: rejected, targetId: MEETING },
      { status: "rejected", actor: admin, note: "Wrong meeting", now: NOW },
    ),
  );

  await world.remove("hopeful");
  const left = await listProposals(db, { proposedBy: "hopeful" });
  expect(left.map((p) => p.status).toSorted()).toEqual([
    "rejected",
    "withdrawn",
    "withdrawn",
    "withdrawn",
  ]);
  for (const p of left) {
    expect(p).toMatchObject({
      reason: "(removed)",
      changes: {},
      base: {},
      evidenceUrl: null,
      proposedBy: { name: "Deleted account", email: null },
    });
  }
  expect(await rowsNaming("hopeful")).toEqual([
    "proposal.proposed_by: 4",
    // The tracking request's withdrawal, and the deletion itself.
    "audit_event.actor_id: 2",
  ]);
  const everything = await sql<{ text: string }>`
    SELECT json_group_array(json_object('a', action, 'b', before, 'c', after, 'n', note)) AS text
    FROM audit_event WHERE actor_id = 'hopeful' OR target_id = 'hopeful'
  `.execute(db);
  expect(everything.rows[0]?.text).not.toMatch(/hopeful|My words/u);
});

test("an approved tracking request keeps the body an admin is adding", async () => {
  const { db } = world;
  await addAccount(world, "asker");
  const changes = { name: "Water District", website: "" };
  const id = await propose(world, "asker", "place", {
    changes,
    reason: "Mine",
  });
  await world.run(
    buildDecision(
      db,
      { id, targetId: MEETING },
      { status: "approved", actor: admin, note: null, now: NOW },
    ),
  );
  await world.remove("asker");
  const [proposal] = await listProposals(db, { id });
  expect(proposal).toMatchObject({ changes, reason: "(removed)" });
});

test("email updates stop only when asked, and unused links always go", async () => {
  const { db } = world;
  const updates = async (id: string) =>
    await db
      .selectFrom("email_subscription")
      .select("id")
      .where("email", "=", `${id}@example.org`)
      .execute();
  await addAccount(world, "keeps-mail");
  await addAccount(world, "stops-mail");
  await world.remove("keeps-mail");
  await world.remove("stops-mail", true);
  expect(await updates("keeps-mail")).toHaveLength(1);
  expect(await updates("stops-mail")).toHaveLength(0);
  const links = await db
    .selectFrom("auth_verification")
    .select("value")
    .execute();
  expect(JSON.stringify(links)).not.toMatch(/-mail@/u);
});

test("the hourly cleanup leaves a deleted account's row alone", async () => {
  const later = new Date(Date.parse(NOW) + 72 * 3_600_000);
  await purgeSignInLeftovers(world.db, later);
  expect(await row("hopeful")).toMatchObject({ name: "Deleted account" });
  const people = await listAccounts(world.db);
  expect(people.map((p) => p.id)).toEqual(["admin"]);
});

test("a deleted account a backup brings back is found, once", async () => {
  await addAccount(world, "quiet");
  const restored = await findRestoredAccounts(world.db, NOW);
  expect(restored.map((r) => r.userId)).toEqual(["quiet"]);
  await world.remove("quiet");
  expect(await findRestoredAccounts(world.db, NOW)).toEqual([]);
});

test("the export has everything but secrets, in plain words", async () => {
  const { db } = world;
  await addAccount(world, "curious", "contributor");
  await propose(world, "curious", "report", {
    changes: {},
    reason: "The link is broken.",
  });
  await addFavorite(db, "curious", BODY);
  const context = { userId: "curious", siteUrl: "https://example.org" };
  const file = await exportAccount(db, context, NOW);
  expect(file).toMatchObject({
    downloaded: NOW,
    account: {
      name: "curious",
      emailAddress: "curious@example.org",
      role: "contributor",
      created: NOW,
      requestToContribute: null,
    },
    signIns: [{ began: NOW }],
    passkeys: [{ name: "My laptop", added: NOW }],
    recoveryCode: { made: NOW },
    favorites: [
      {
        name: expect.any(String) as string,
        place: expect.any(String) as string,
        address: `https://example.org/bodies/${BODY}`,
      },
    ],
    suggestionsAndReports: [
      {
        type: "Problem report",
        about: `https://example.org/meetings/${MEETING}`,
        whatYouWrote: "The link is broken.",
        outcome: "Waiting for review",
      },
    ],
    emailUpdates: [{ confirmed: NOW }],
  });
  expect(JSON.stringify(file)).not.toContain("secret-");
  expect(file.leftOut).toContainEqual(
    expect.stringContaining("recovery code's hash"),
  );
});
