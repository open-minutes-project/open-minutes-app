import type { CompiledQuery } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";

import {
  buildAddChannel,
  buildAddRecordLink,
  parseChannelId,
  type Db,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;

const meeting = "meeting_01m9pc0000000000000000000r";
const body = "body_01m9nvzyrnf25txmsjrdjbrec4";
const admin = { id: "user-admin", role: "admin" };
const now = "2026-12-13T12:00:00.000Z";
const channelId = "UC0123456789abcdefghij_-";
const playlistId = "PL0123456789abcdefghijklmnopqrs_-";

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
    .values({
      id: admin.id,
      name: "Admin",
      email: "admin@example.org",
      role: "admin",
      created_at: now,
      updated_at: now,
    })
    .execute();
  await db
    .insertInto("meeting")
    .values({
      id: meeting,
      title: "Regular Meeting",
      start_at: "2027-01-05T02:00:00Z",
      time_zone: "America/Los_Angeles",
    })
    .execute();
});

afterAll(async () => {
  await testDb.dispose();
});

test("adds record links as hand-entered records, numbered by type", async () => {
  const add = (url: string) =>
    run(
      buildAddRecordLink(
        db,
        { meetingId: meeting, type: "minutes", url },
        { actor: admin, note: "On the clerk's page", now },
      ),
    );
  await add("https://example.org/a.pdf");
  await add("https://example.org/b.pdf");
  const rows = await db
    .selectFrom("artifact")
    .innerJoin(
      "artifact_version",
      "artifact_version.artifact_id",
      "artifact.id",
    )
    .select(["sequence", "source_id", "source_url", "stage"])
    .where("meeting_id", "=", meeting)
    .orderBy("sequence")
    .execute();
  expect(rows).toEqual([
    {
      sequence: 1,
      source_id: null,
      source_url: "https://example.org/a.pdf",
      stage: "approved",
    },
    {
      sequence: 2,
      source_id: null,
      source_url: "https://example.org/b.pdf",
      stage: "approved",
    },
  ]);
  const audit = await db
    .selectFrom("audit_event")
    .select(["action", "target_id"])
    .where("action", "=", "record.add")
    .execute();
  expect(audit).toHaveLength(2);
});

test("adds a recording channel once", async () => {
  const channel = { bodyId: body, channelId, titleIncludes: "Board" };
  await run(buildAddChannel(db, channel, { actor: admin, now }));
  await run(buildAddChannel(db, channel, { actor: admin, now }));
  const rows = await db
    .selectFrom("recording_channel")
    .select(["title_includes"])
    .where("channel_id", "=", channelId)
    .execute();
  expect(rows).toEqual([{ title_includes: "Board" }]);
});

test.each([
  [channelId, channelId],
  [`https://www.youtube.com/channel/${channelId}`, channelId],
  [`https://www.youtube.com/channel/${channelId}/videos`, channelId],
  ["https://www.youtube.com/@ncsd", undefined],
  ["UCshort", undefined],
  [playlistId, playlistId],
  [`https://www.youtube.com/playlist?list=${playlistId}`, playlistId],
  [`https://youtube.com/playlist?si=x&list=${playlistId}&jct=y`, playlistId],
  [`https://www.youtube.com/watch?v=mcIuKuyAaHE&list=${playlistId}`, undefined],
  ["PLshort", undefined],
])("parseChannelId(%s)", (text, expected) => {
  expect(parseChannelId(text)).toBe(expected);
});
