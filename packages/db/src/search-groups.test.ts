import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { search, type Db, type SearchParams } from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

/**
 * An ID for a record these tests add.
 * @param prefix The kind of record.
 * @param n Its number.
 * @returns A TypeID.
 */
function id<P extends string>(prefix: P, n: number): `${P}_${string}` {
  return `${prefix}_${String(n).padStart(26, "0")}`;
}

/**
 * Adds a meeting whose agenda items and attachments are given.
 * @param n Its number, also its day in January 2027.
 * @param items Each agenda item's title and its attachments' titles.
 * @param title The meeting's title.
 */
async function addMeeting(
  n: number,
  items: [title: string, attachments: string[]][],
  title = "Regular Session",
): Promise<void> {
  await db
    .insertInto("meeting")
    .values({
      id: id("meeting", n),
      title,
      start_at: `2027-01-${String(n).padStart(2, "0")}T18:00:00Z`,
      time_zone: "America/Los_Angeles",
    })
    .execute();
  await db
    .insertInto("agenda_item")
    .values(
      items.map(([itemTitle], i) => ({
        id: id("agenda_item", n * 10 + i),
        meeting_id: id("meeting", n),
        position: i + 1,
        title: itemTitle,
      })),
    )
    .execute();
  const documents = items.flatMap(([, attachments], i) =>
    attachments.map((name, j) => ({
      id: id("artifact", n * 100 + i * 10 + j),
      meeting_id: id("meeting", n),
      agenda_item_id: id("agenda_item", n * 10 + i),
      type: "attachment" as const,
      title: name,
    })),
  );
  if (documents.length > 0) {
    await db.insertInto("artifact").values(documents).execute();
  }
}

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
  await addMeeting(1, [
    ["Wombat crossing", ["wombat crossing "]],
    ["IX.C. Wombat budget", ["Wombat budget", "Wombat budget slides"]],
    ["The new wombat budget", ["wombat budget"]],
  ]);
  // Five matches, and a match in the title.
  await addMeeting(
    2,
    [1, 2, 3, 4, 5].map((n) => [`Quokka permit ${n}`, []]),
    "Quokka hearing",
  );
  await Promise.all(
    [3, 4, 5].map((n) =>
      addMeeting(n, [[`Discuss quokka habitat plan ${n}`, []]]),
    ),
  );
});

afterAll(async () => {
  await dispose();
});

describe("attachments that repeat their agenda item", () => {
  test("show once, as the item", async () => {
    const found = await search(db, { query: "wombat" });
    const results = found.groups[0]!.results;
    const crossing = await search(db, { query: "wombat crossing" });
    expect(crossing.total).toBe(1);
    expect(crossing.groups[0]?.results).toMatchObject([
      { kind: "agenda_item", attachments: 1 },
    ]);
    // Three items, and two attachments that say something else.
    expect(found.total).toBe(5);
    expect(results).toHaveLength(3);
  });

  test("may leave out the item's outline number, but no other words", async () => {
    const { groups } = await search(db, {
      query: "wombat budget",
      meetingId: id("meeting", 1),
    });
    const shown = groups[0]!.results.map((r) => [
      r.kind,
      r.title.map((s) => s.text).join(""),
      r.attachments,
    ]);
    expect(shown.toSorted()).toEqual([
      ["agenda_item", "IX.C. Wombat budget", 1],
      ["agenda_item", "The new wombat budget", 0],
      ["artifact", "Wombat budget slides", 0],
      ["artifact", "wombat budget", 0],
    ]);
  });

  test("still show when only attachments are asked for", async () => {
    const found = await search(db, {
      query: "wombat crossing",
      artifactType: "attachment",
    });
    expect(found.total).toBe(1);
    expect(found.groups[0]?.results[0]?.kind).toBe("artifact");
  });
});

describe("meetings", () => {
  test("show their best three matches, with a count of them all", async () => {
    const found = await search(db, { query: "quokka" });
    expect(found).toMatchObject({ total: 9, meetings: 4, pages: 1 });
    const hearing = found.groups.find(
      (g) => g.meeting.id === id("meeting", 2),
    )!;
    // The title's own match is in the heading, not among the three.
    expect(hearing.matches).toBe(6);
    expect(hearing.results).toHaveLength(3);
    expect(hearing.meeting.heading[0]).toEqual({ text: "Quokka", match: true });
  });

  const sorts: NonNullable<SearchParams["sort"]>[] = ["relevance", "newest"];
  test.each(sorts)("never repeat across pages, sorted by %s", async (sort) => {
    const pages = await Promise.all(
      [1, 2, 3].map((page) =>
        search(db, { query: "quokka", sort, page, pageSize: 2 }),
      ),
    );
    const ids = pages.map((p) => p.groups.map((g) => g.meeting.id));
    expect(ids.map((p) => p.length)).toEqual([2, 2, 0]);
    expect(new Set(ids.flat()).size).toBe(4);
    // A page past the end still knows the totals.
    expect(pages.map((p) => [p.total, p.pages])).toEqual([
      [9, 2],
      [9, 2],
      [9, 2],
    ]);
  });

  test("sort by best match or by date", async () => {
    const best = await search(db, { query: "quokka" });
    expect(best.groups[0]?.meeting.id).toBe(id("meeting", 2));
    const newest = await search(db, { query: "quokka", sort: "newest" });
    expect(newest.groups.map((g) => g.meeting.id)).toEqual(
      [5, 4, 3, 2].map((n) => id("meeting", n)),
    );
  });

  test("page through every match when searching one", async () => {
    const one = { query: "quokka", meetingId: id("meeting", 2), pageSize: 2 };
    const pages = await Promise.all(
      [1, 2, 3].map((page) => search(db, { ...one, page })),
    );
    expect(pages[0]).toMatchObject({ total: 6, meetings: 1, pages: 3 });
    const ids = pages.flatMap((p) => p.groups[0]!.results.map((r) => r.id));
    expect(new Set(ids).size).toBe(5);
  });
});
