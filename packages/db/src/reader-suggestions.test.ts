import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { addAccount, NOW, propose, type Accounts } from "./accounts.fixture.ts";
import {
  buildDecision,
  buildRemoveWording,
  buildSetReaderSuggestions,
  buildSuspend,
  createProposalWithin,
  listProposals,
  readerSuggestionsOpen,
} from "./index.ts";
import { admin, openReports, report } from "./link-reports.fixture.ts";

let world: Accounts;

beforeEach(async () => {
  world = await openReports();
});

afterEach(async () => {
  await world.testDb.dispose();
});

const limits = { kinds: ["link", "speakers"], perDay: 3, waiting: 2 } as const;

/**
 * Sends the reader's report.
 * @param now When.
 * @returns Whether it was saved.
 */
async function send(now = NOW): Promise<boolean> {
  const input = { ...report("ruth"), now };
  return await createProposalWithin(world.db, input, limits);
}

/**
 * Rejects everything that waits.
 * @returns Nothing.
 */
async function decideAll(): Promise<void> {
  await world.db.updateTable("proposal").set({ status: "rejected" }).execute();
}

describe("limits", () => {
  test("hold when many are sent at once", async () => {
    const sent = await Promise.all(
      Array.from({ length: 6 }, () =>
        createProposalWithin(world.db, report("ruth"), limits),
      ),
    );
    expect(sent.filter(Boolean)).toHaveLength(2);
  });

  test("count what waits and what was sent in the last day", async () => {
    await send();
    await send();
    expect(await send()).toBe(false);
    await decideAll();
    expect(await send()).toBe(true);
    await decideAll();
    expect(await send()).toBe(false);
    expect(await send("2026-12-31T12:00:01.000Z")).toBe(true);
  });

  test("leave other people and other kinds alone", async () => {
    await addAccount(world, "ann");
    await propose(world, "ruth", "report", { changes: {}, reason: "x" });
    const one = { ...limits, waiting: 1 };
    expect(await createProposalWithin(world.db, report("ruth"), one)).toBe(
      true,
    );
    expect(await createProposalWithin(world.db, report("ann"), one)).toBe(true);
  });
});

test("wording can be taken out of a rejected suggestion, and only then", async () => {
  const { db, run } = world;
  const id = await propose(world, "ruth", "speakers", {
    changes: { speakers: { 3: { kind: "named", name: "Alex Doe" } } },
    reason: "Alex lives next door",
  });
  await run([buildRemoveWording(db, id)]);
  expect((await listProposals(db, { id }))[0]?.reason).toContain("Alex");
  const [proposal] = await listProposals(db, { id });
  await run([
    ...buildDecision(db, proposal!, {
      status: "rejected",
      actor: admin,
      note: "Not an official",
      now: NOW,
    }),
    buildRemoveWording(db, id),
  ]);
  const row = await db
    .selectFrom("proposal")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  expect(JSON.stringify(row)).not.toContain("Alex");
  expect(row.review_note).toBe("Not an official");
});

test("suspending someone rejects their wrong links and names", async () => {
  const { db, run } = world;
  await propose(world, "ruth", "link", report("ruth"));
  await propose(world, "ruth", "speakers", { changes: {}, reason: "x" });
  await run(buildSuspend(db, "ruth", "Spam", admin, NOW));
  expect(
    (await listProposals(db, { proposedBy: "ruth" })).map((p) => p.status),
  ).toEqual(["rejected", "rejected"]);
});

test("an admin can stop and resume readers' suggestions", async () => {
  const { db, run } = world;
  expect(await readerSuggestionsOpen(db)).toBe(true);
  await run(buildSetReaderSuggestions(db, false, admin, NOW));
  expect(await readerSuggestionsOpen(db)).toBe(false);
  await run(buildSetReaderSuggestions(db, true, admin, NOW));
  expect(await readerSuggestionsOpen(db)).toBe(true);
});
