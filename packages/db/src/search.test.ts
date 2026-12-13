import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  search,
  startOfLocalDay,
  toMatchQuery,
  toSegments,
  type Db,
  type SearchResult,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const seeded = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const council = "body_01m9nvzyrnf25txmv53yycr8b6";
const clackamas = "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe";

/**
 * Joins a result's title runs back into plain text.
 * @param result A search result.
 * @returns The title.
 */
function titleText(result: SearchResult): string {
  return result.title.map((s) => s.text).join("");
}

/**
 * Titles of every result for a query.
 * @param query The words typed.
 * @returns Plain titles, best match first.
 */
async function titles(query: string): Promise<string[]> {
  return (await search(db, { query })).results.map((r) => titleText(r));
}

/**
 * How many results a search finds.
 * @param params The query and filters.
 * @returns The total across pages.
 */
async function total(params: Parameters<typeof search>[1]): Promise<number> {
  return (await search(db, params)).total;
}

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

describe("toMatchQuery", () => {
  test("quotes each word so operators and punctuation are plain text", () => {
    expect(toMatchQuery("bridge NOT OR")).toBe('"bridge" "NOT" "OR"');
    expect(toMatchQuery('"Bull Run" bridge*')).toBe('"Bull Run" "bridge"');
    expect(toMatchQuery("Z0155-26")).toBe('"Z0155 26"');
    expect(toMatchQuery('  "" -- ')).toBeNull();
  });
});

describe("toSegments", () => {
  test("splits marked text into runs", () => {
    expect(toSegments("a \u0002b\u0003 c")).toEqual([
      { text: "a ", match: false },
      { text: "b", match: true },
      { text: " c", match: false },
    ]);
  });
});

describe("startOfLocalDay", () => {
  test("uses the zone's offset on that date", () => {
    const zone = "America/Los_Angeles";
    expect(startOfLocalDay("2026-12-03", zone)).toBe(
      "2026-12-03T08:00:00.000Z",
    );
    expect(startOfLocalDay("2026-07-01", zone)).toBe(
      "2026-07-01T07:00:00.000Z",
    );
    // Clocks change at 2 am, after midnight.
    expect(startOfLocalDay("2026-03-08", zone)).toBe(
      "2026-03-08T08:00:00.000Z",
    );
  });
});

describe("matching seeded records", () => {
  test("finds agenda items by stem and highlights the match", async () => {
    const { results } = await search(db, { query: "bridges" });
    const item = results.find((r) => r.agendaNumber === "VI.B.2");
    expect(item?.kind).toBe("agenda_item");
    expect(item?.title).toContainEqual({ text: "Bridge", match: true });
    expect(item?.meeting).toMatchObject({
      id: seeded,
      bodyName: "Board of County Commissioners",
    });
  });

  test("finds documents by title, with their agenda item", async () => {
    const { results } = await search(db, { query: "Z0155-26" });
    expect(results.map((r) => r.kind).toSorted()).toEqual([
      "agenda_item",
      "artifact",
    ]);
    expect(results.find((r) => r.kind === "artifact")).toMatchObject({
      artifactType: "attachment",
      agendaItemId: "agenda_item_01m9nx1hntet385g5kwa6bk548",
    });
  });

  test("finds meetings by title", async () => {
    const { results } = await search(db, { query: "business meeting" });
    expect(results.map((r) => [r.kind, r.id])).toContainEqual([
      "meeting",
      seeded,
    ]);
  });

  test("excerpts descriptions around the match", async () => {
    const { results } = await search(db, { query: "testimony" });
    expect(results[0]?.excerpt).toContainEqual({
      text: "testimony",
      match: true,
    });
  });

  test("returns nothing for an empty query", async () => {
    expect(await search(db, { query: "  " })).toMatchObject({
      total: 0,
      results: [],
    });
  });
});

describe("filters and pages", () => {
  test("filters by body and jurisdiction", async () => {
    expect(await total({ query: "bridge" })).toBe(2);
    expect(await total({ query: "bridge", bodyId: bcc })).toBe(2);
    expect(await total({ query: "bridge", bodyId: council })).toBe(0);
    expect(await total({ query: "bridge", jurisdictionId: clackamas })).toBe(2);
  });

  test("filters by document type", async () => {
    const docs = await search(db, {
      query: "amendment",
      artifactType: "attachment",
    });
    expect(docs.total).toBeGreaterThan(0);
    expect(new Set(docs.results.map((r) => r.artifactType))).toEqual(
      new Set(["attachment"]),
    );
    expect(await total({ query: "amendment", artifactType: "minutes" })).toBe(
      0,
    );
  });

  test("filters by the meeting's local date", async () => {
    // 2026-12-03 10:00 PST.
    const on = { query: "bridge", from: "2026-12-03", to: "2026-12-03" };
    expect(await total(on)).toBe(2);
    expect(await total({ ...on, from: "2026-12-04" })).toBe(0);
    expect(await total({ ...on, to: "2026-12-02" })).toBe(0);
  });

  test("pages through results", async () => {
    const all = await search(db, { query: "amendment" });
    const second = await search(db, {
      query: "amendment",
      page: 2,
      pageSize: 3,
    });
    expect(second.total).toBe(all.total);
    expect(second.results.map((r) => r.id)).toEqual(
      all.results.slice(3, 6).map((r) => r.id),
    );
  });
});

const meetingId = "meeting_01m9nxzzzzezzzzzzzzzzzzzzz";
const itemId = "agenda_item_01m9nxzzzzezzzzzzzzzzzzzzz";
const artifactId = "artifact_01m9nxzzzzezzzzzzzzzzzzzzz";

/** Adds a meeting with one agenda item and one document. */
async function insertMeeting(): Promise<void> {
  await db
    .insertInto("meeting")
    .values({
      id: meetingId,
      title: "Quokka Workshop",
      start_at: "2027-01-05T02:00:00Z",
      time_zone: "America/Los_Angeles",
    })
    .execute();
  await db
    .insertInto("agenda_item")
    .values({
      id: itemId,
      meeting_id: meetingId,
      position: 1,
      title: "Wombat habitat",
      description: "Discussion of marsupial corridors",
    })
    .execute();
  await db
    .insertInto("artifact")
    .values({
      id: artifactId,
      meeting_id: meetingId,
      type: "packet",
      title: "Numbat packet.pdf",
    })
    .execute();
}

/**
 * Retitles the inserted document.
 * @param title The new title, or `null` for none.
 */
async function setDocumentTitle(title: string | null): Promise<void> {
  await db
    .updateTable("artifact")
    .set({ title })
    .where("id", "=", artifactId)
    .execute();
}

// These run in order against one new meeting.
describe("index stays in step with records", () => {
  test("indexes new records", async () => {
    await insertMeeting();
    expect(await titles("quokka")).toEqual(["Quokka Workshop"]);
    expect(await titles("marsupial")).toEqual(["Wombat habitat"]);
    expect(await titles("numbat")).toEqual(["Numbat packet.pdf"]);
  });

  test("counts an evening meeting on its local date", async () => {
    const day = { query: "quokka", from: "2027-01-04", to: "2027-01-04" };
    expect(await total(day)).toBe(1);
  });

  test("reindexes changed text", async () => {
    await db
      .updateTable("meeting")
      .set({ title: "Echidna Workshop" })
      .where("id", "=", meetingId)
      .execute();
    await db
      .updateTable("agenda_item")
      .set({ description: null })
      .where("id", "=", itemId)
      .execute();
    expect(await titles("quokka")).toEqual([]);
    expect(await titles("echidna")).toEqual(["Echidna Workshop"]);
    expect(await titles("marsupial")).toEqual([]);
    expect(await titles("wombat")).toEqual(["Wombat habitat"]);
  });

  test("drops untitled documents and adds them back once titled", async () => {
    await setDocumentTitle(null);
    expect(await titles("numbat")).toEqual([]);
    await setDocumentTitle("Bilby packet.pdf");
    expect(await titles("bilby")).toEqual(["Bilby packet.pdf"]);
  });

  test("removes a deleted meeting with its items and documents", async () => {
    await db.deleteFrom("meeting").where("id", "=", meetingId).execute();
    expect(await titles("echidna")).toEqual([]);
    expect(await titles("wombat")).toEqual([]);
    expect(await titles("bilby")).toEqual([]);
    const left = await db
      .selectFrom("search_entry")
      .select("record_id")
      .where("meeting_id", "=", meetingId)
      .execute();
    expect(left).toEqual([]);
  });
});

test("filters by meeting", async () => {
  const all = await search(db, { query: "bridge" });
  const inSeeded = all.results.filter((r) => r.meeting.id === seeded);
  expect(await total({ query: "bridge", meetingId: seeded })).toBe(
    inSeeded.length,
  );
  expect(
    await total({
      query: "bridge",
      meetingId: "meeting_00000000000000000000000000",
    }),
  ).toBe(0);
});
