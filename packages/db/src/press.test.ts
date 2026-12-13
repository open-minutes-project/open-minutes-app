import type { D1Database } from "@cloudflare/workers-types";
import type { CompiledQuery } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  buildDeletePressItem,
  buildSavePressItem,
  describePressTargets,
  listPressCoverage,
  listPressItems,
  listProblemPressLinks,
  queuePressLinks,
  parsePressTarget,
  type Db,
  type PressInput,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let d1: D1Database;
let dispose: () => Promise<void>;

const meeting = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const item = "agenda_item_01m9nx1hntes7t26y3hxhx0bqj";
const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const roberts = "person_01m9nxjx1re7grhsn2rqs12h3f";
const admin = "user_admin";

const article: PressInput = {
  url: "https://news.example.org/2026/12/land-use",
  headline: "County adopts land use ordinance",
  outlet: "Example News",
  author: "Sam Reporter",
  publishedOn: "2026-12-04",
  archiveUrl: "https://web.archive.org/web/2026/https://news.example.org/x",
  targets: [meeting, item, roberts],
};

/**
 * Runs statements as one D1 batch, as the web app does.
 * @param statements Compiled queries.
 * @returns Nothing.
 */
async function run(statements: readonly CompiledQuery[]): Promise<void> {
  await d1.batch(
    statements.map((s) =>
      d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
}

/**
 * Saves a press item through the batch statements.
 * @param input The item.
 * @param id The item to edit; omit to add one.
 * @returns Its ID.
 */
async function save(input: PressInput, id?: string): Promise<string> {
  const plan = await buildSavePressItem(db, input, {
    id,
    userId: admin,
    now: new Date().toISOString(),
  });
  await run(plan.statements);
  return plan.id;
}

beforeAll(async () => {
  ({ d1, db, dispose } = await createTestDatabase());
  await db
    .insertInto("auth_user")
    .values({
      id: admin,
      name: "Admin",
      email: "admin@example.org",
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    })
    .execute();
});

afterAll(async () => {
  await dispose();
});

describe("parsePressTarget", () => {
  test.each([
    [meeting, meeting],
    [`https://site.example/meetings/${meeting}/business`, meeting],
    [`/meetings/${meeting}/business#${item}`, item],
    [`/bodies/${bcc.toUpperCase()}/board`, bcc],
    ["https://news.example.org/story", undefined],
    ["source_01m9nx1hnafqv8dves3c34zq0m", undefined],
  ])("%s", (text, expected) => {
    expect(parsePressTarget(text)).toBe(expected);
  });
});

describe("describePressTargets", () => {
  test("names each kind of record and leaves out unknown ones", async () => {
    const found = await describePressTargets(db, [
      meeting,
      item,
      bcc,
      roberts,
      "person_01m9nxjx1re7grhsn2rqs12h3z",
    ]);
    expect([...found.values()]).toMatchObject([
      { kind: "meeting", title: "Business Meeting" },
      { kind: "agenda_item", number: "IV", meeting: { id: meeting } },
      { kind: "body", name: "Board of County Commissioners" },
      { kind: "person", name: "Craig Roberts" },
    ]);
  });
});

let id: string;

describe("press items", () => {
  test("are saved with their links and who added them", async () => {
    id = await save(article);
    const [saved] = await listPressItems(db, id);
    expect(saved).toMatchObject({
      headline: article.headline,
      author: "Sam Reporter",
      publishedOn: "2026-12-04",
      addedBy: "admin@example.org",
    });
    expect(saved?.links.map((l) => [l.kind, l.id, l.addedBy])).toEqual([
      ["meeting", meeting, "admin@example.org"],
      ["agenda_item", item, "admin@example.org"],
      ["person", roberts, "admin@example.org"],
    ]);
  });

  test("show on the meeting once, naming the agenda items", async () => {
    const coverage = await listPressCoverage(db, meeting);
    expect(coverage).toHaveLength(1);
    expect(coverage[0]).toMatchObject({
      url: article.url,
      agendaItems: [{ id: item, number: "IV" }],
    });
  });

  test("show on linked people and not on unlinked bodies", async () => {
    expect(await listPressCoverage(db, roberts)).toHaveLength(1);
    expect(await listPressCoverage(db, bcc)).toEqual([]);
    expect(await listPressCoverage(db, item)).toEqual([]);
  });
});

describe("press items, edited", () => {
  test("keep links that stay when edited, and drop the rest", async () => {
    const [before] = await listPressItems(db, id);
    await save({ ...article, headline: "Edited", targets: [roberts, bcc] }, id);
    const [after] = await listPressItems(db, id);
    expect(after?.headline).toBe("Edited");
    expect(after?.links.map((l) => l.id)).toEqual([bcc, roberts]);
    expect(after?.links[1]?.addedAt).toBe(
      before?.links.find((l) => l.id === roberts)?.addedAt,
    );
    expect(await listPressCoverage(db, meeting)).toEqual([]);
    expect(await listPressCoverage(db, bcc)).toHaveLength(1);
  });

  test("have unique URLs", async () => {
    await expect(save(article)).rejects.toThrow(/UNIQUE/u);
  });

  test("are queued for link-health checks", async () => {
    await queuePressLinks(db);
    await queuePressLinks(db);
    await db
      .updateTable("link_check")
      .set({ status: "broken", detail: "HTTP 404" })
      .where("url", "=", article.url)
      .execute();
    expect(await listProblemPressLinks(db)).toMatchObject([
      {
        url: article.url,
        status: "broken",
        archiveUrl: article.archiveUrl,
        pressItem: { id, headline: "Edited" },
      },
    ]);
    expect(await listPressCoverage(db, roberts)).toMatchObject([
      { broken: true },
    ]);
  });

  test("are deleted with their links", async () => {
    await run(buildDeletePressItem(db, id));
    expect(await listPressItems(db)).toEqual([]);
    const links = await db.selectFrom("press_link").selectAll().execute();
    expect(links).toEqual([]);
  });
});

describe("press_link", () => {
  test("must link exactly one record", async () => {
    const pressId = await save({ ...article, url: "https://a.example/1" });
    await expect(
      db
        .insertInto("press_link")
        .values({
          id: "press_link_01m9nx1hnafqv8dves3c34zq0m",
          press_item_id: pressId,
          meeting_id: meeting,
          body_id: bcc,
          added_by: admin,
        })
        .execute(),
    ).rejects.toThrow(/CHECK/u);
  });
});
