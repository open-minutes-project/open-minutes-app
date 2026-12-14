import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  countSitemapMeetingPages,
  listSitemapDirectory,
  listSitemapMeetings,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

describe("sitemap records", () => {
  test("lists every place, body and person with when it changed", async () => {
    const directory = await listSitemapDirectory(db);
    const total = async (table: "jurisdiction" | "body" | "person") =>
      Number(
        (
          await db
            .selectFrom(table)
            .select((eb) => eb.fn.countAll<number>().as("n"))
            .executeTakeFirstOrThrow()
        ).n,
      );
    expect(directory.jurisdictions).toHaveLength(await total("jurisdiction"));
    expect(directory.bodies).toHaveLength(await total("body"));
    expect(directory.people).toHaveLength(await total("person"));
    expect(directory.bodies[0]).toMatchObject({
      id: expect.stringMatching(/^body_/u),
      name: expect.any(String),
      updatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/u),
    });
  });

  test("pages meetings, with at least one page", async () => {
    expect(await countSitemapMeetingPages(db)).toBe(1);
    const meetings = await listSitemapMeetings(db, 1);
    expect(meetings.length).toBeGreaterThan(0);
    expect(meetings[0]).toMatchObject({
      id: expect.stringMatching(/^meeting_/u),
      timeZone: expect.any(String),
    });
    expect(await listSitemapMeetings(db, 2)).toEqual([]);
  });
});
