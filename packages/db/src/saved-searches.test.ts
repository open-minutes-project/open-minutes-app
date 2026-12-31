import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { addAccount, openAccounts } from "./accounts.fixture.ts";
import {
  countMatches,
  exportAccount,
  findSavedSearch,
  getSavedSearch,
  listSavedSearches,
  maxSavedSearches,
  newSince,
  removeSavedSearch,
  saveMachineTranscript,
  saveSearch,
  search,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

const board = "body_01m9nvzyrnf25txmsjrdjbrec4";
const county = "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe";
const old = "2026-12-01T00:00:00.000Z";
const since = "2026-12-20T00:00:00.000Z";
const recent = "2026-12-21T00:00:00.000Z";
let db: Db;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
  const dates = { created_at: old, updated_at: old };
  await db
    .insertInto("auth_user")
    .values(
      ["ann", "bo"].map((id) =>
        Object.assign({ id, name: id, email: `${id}@example.org` }, dates),
      ),
    )
    .execute();
});

beforeEach(async () => {
  await db.deleteFrom("saved_search").execute();
});

afterAll(async () => {
  await dispose();
});

test("keeps phrases, accents and filters, and names the filters", async () => {
  const wanted = {
    query: `  "Bull Run"   Café `,
    bodyId: board,
    jurisdictionId: county,
    artifactType: "minutes" as const,
    transcript: "yes" as const,
  };
  expect(await saveSearch(db, "ann", wanted)).toBe(true);
  const [saved] = await listSavedSearches(db, "ann");
  expect(saved).toMatchObject({
    query: `"Bull Run" Café`,
    body: { id: board, placeName: "Clackamas County" },
    jurisdiction: { id: county, name: "Clackamas County" },
    artifactType: "minutes",
    transcript: "yes",
  });
  expect(await getSavedSearch(db, "ann", saved!.id)).toEqual({
    ...wanted,
    query: `"Bull Run" Café`,
  });
});

test("saves the same search once, whatever its case, spaces or accent form", async () => {
  await saveSearch(db, "ann", { query: "Café zoning" });
  await saveSearch(db, "ann", { query: " cafe\u0301   ZONING " });
  expect(await listSavedSearches(db, "ann")).toHaveLength(1);
  // Another filter, or a phrase, finds other things.
  await saveSearch(db, "ann", { query: "café zoning", bodyId: board });
  await saveSearch(db, "ann", { query: `"café zoning"` });
  expect(await listSavedSearches(db, "ann")).toHaveLength(3);
});

test("stops at the limit, but still knows a search that's already saved", async () => {
  for (let i = 0; i < maxSavedSearches; i++) {
    // oxlint-disable-next-line no-await-in-loop -- one after another, to fill it
    expect(await saveSearch(db, "ann", { query: `word ${i}` })).toBe(true);
  }
  expect(await saveSearch(db, "ann", { query: "one more" })).toBe(false);
  expect(await saveSearch(db, "ann", { query: "Word 3" })).toBe(true);
  expect(await listSavedSearches(db, "ann")).toHaveLength(maxSavedSearches);
  expect(await saveSearch(db, "bo", { query: "one more" })).toBe(true);
});

test("only the owner can find, read or remove a search", async () => {
  await saveSearch(db, "ann", { query: "zoning" });
  const id = (await findSavedSearch(db, "ann", { query: "zoning" }))!;
  expect(await findSavedSearch(db, "bo", { query: "zoning" })).toBeNull();
  expect(await getSavedSearch(db, "bo", id)).toBeNull();
  expect(await listSavedSearches(db, "bo")).toEqual([]);
  await removeSavedSearch(db, "bo", id);
  expect(await listSavedSearches(db, "ann")).toHaveLength(1);
  await removeSavedSearch(db, "ann", id);
  expect(await listSavedSearches(db, "ann")).toEqual([]);
});

test("a search keeps its filter when the body is gone", async () => {
  await saveSearch(db, "ann", { query: "zoning", bodyId: "body_gone" });
  const [saved] = await listSavedSearches(db, "ann");
  expect(saved?.body).toEqual({ id: "body_gone", name: null, placeName: null });
});

test("the export lists saved searches, and deleting an account removes them", async () => {
  const world = await openAccounts();
  await addAccount(world, "cat");
  await saveSearch(world.db, "cat", { query: "zoning", bodyId: board });
  const context = { userId: "cat", siteUrl: "https://example.org" };
  expect(await exportAccount(world.db, context, recent)).toMatchObject({
    savedSearches: [
      { words: "zoning", publicBody: `https://example.org/bodies/${board}` },
    ],
  });
  await world.remove("cat");
  expect(await listSavedSearches(world.db, "cat")).toEqual([]);
  await world.testDb.dispose();
});

test("new means the last 7 days", () => {
  expect(newSince(new Date("2026-12-31T12:00:00Z"))).toBe(
    "2026-12-24T12:00:00.000Z",
  );
});

/**
 * Adds a meeting about numbats with an agenda item and its attachments.
 * @param n Tells its IDs apart.
 * @param found When the meeting, item and attachments were found.
 * @returns Nothing.
 */
async function addMeeting(
  n: number,
  found: { meeting: string; item: string; attachments: [string, string][] },
): Promise<void> {
  const meeting = `meeting_0${n}`;
  await db
    .insertInto("meeting")
    .values({
      id: meeting,
      title: "Numbat hearing",
      start_at: "2019-01-05T18:00:00Z",
      time_zone: "America/Los_Angeles",
      created_at: found.meeting,
    })
    .execute();
  await db
    .insertInto("agenda_item")
    .values({
      id: `agenda_item_0${n}`,
      meeting_id: meeting,
      position: 1,
      title: "Numbat permit",
      created_at: found.item,
    })
    .execute();
  await db
    .insertInto("artifact")
    .values(
      found.attachments.map(([title, at], i) => ({
        id: `artifact_0${n}${i}`,
        meeting_id: meeting,
        agenda_item_id: `agenda_item_0${n}`,
        type: "attachment" as const,
        title,
        created_at: at,
      })),
    )
    .execute();
}

test("finds records by when each was found, not by the meeting's date", async () => {
  // Found long ago, but for a map, and a copy of the item, added since.
  await addMeeting(1, {
    meeting: old,
    item: old,
    attachments: [
      ["Numbat map", recent],
      ["Numbat permit", recent],
    ],
  });
  // An old meeting found just now. The attachment only repeats its item.
  await addMeeting(2, {
    meeting: recent,
    item: recent,
    attachments: [["Numbat permit", recent]],
  });
  const params = { query: "numbat", foundAfter: since };
  const found = await search(db, params);
  expect(found.total).toBe(4);
  expect(found.meetings).toBe(2);
  expect(await countMatches(db, params, 51)).toBe(4);
  expect(await countMatches(db, params, 3)).toBe(3);
  expect(await countMatches(db, { query: "numbat" }, 51)).toBe(5);
  const later = { query: "numbat", foundAfter: "2026-12-22T00:00:00.000Z" };
  expect(await countMatches(db, later, 51)).toBe(0);
  expect(await countMatches(db, { ...params, query: "—" }, 51)).toBe(0);
});

test("a transcript made again with speaker labels isn't new", async () => {
  const youtubeId = "WihTFpJ9XLA";
  await db
    .updateTable("artifact")
    .set({ extras: JSON.stringify({ youtubeId }) })
    .where("id", "=", "artifact_01m9nx1hnvfgv93rjbz3mqda7p")
    .execute();
  const save = async (label: { speaker?: number }) => {
    await saveMachineTranscript(
      { db },
      {
        youtubeId,
        audioSource: "youtube",
        engine: "worker",
        model: "example",
        segments: [
          {
            start: 0,
            text: "The wallaby report.",
            ...label,
          },
        ],
      },
    );
  };
  await save({});
  const params = { query: "wallaby", foundAfter: since };
  expect(await countMatches(db, params, 51)).toBe(1);
  await db
    .updateTable("artifact")
    .set({ created_at: old })
    .where("type", "=", "transcript")
    .execute();
  await save({ speaker: 1 });
  expect(await countMatches(db, { query: "wallaby" }, 51)).toBe(1);
  expect(await countMatches(db, params, 51)).toBe(0);
});
