import { afterAll, beforeAll, expect, test } from "vitest";

import { saveMachineTranscript, search, type Db } from "./index.ts";
import { createTestDatabase } from "./testing.ts";

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
let db: Db;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

const scope = { bodyId: bcc, from: "2026-12-03", to: "2026-12-03" };
test("counts known meetings once, independently of keywords and record filters", async () => {
  const found = await search(db, { ...scope, query: "bridge" });
  expect(found.coverage).toEqual({
    bodyId: bcc,
    meetings: 1,
    agendaItems: 1,
    minutesTitles: 1,
    transcripts: 0,
  });
  const empty = await search(db, {
    ...scope,
    query: "nonexistent",
    transcript: "yes",
  });
  expect(empty.total).toBe(0);
  expect(empty.coverage).toEqual(found.coverage);
});
test("distinguishes an empty date range from an unknown body", async () => {
  const query = "bridge";
  expect(
    (await search(db, { bodyId: bcc, query, to: "1800-01-01" })).coverage,
  ).toMatchObject({ bodyId: bcc, meetings: 0 });
  expect((await search(db, { bodyId: "unknown", query })).coverage).toBeNull();
  expect((await search(db, { query })).coverage).toBeNull();
});

test("counts all three kinds of searchable evidence once a transcript is available", async () => {
  const youtubeId = "WihTFpJ9XLA";
  await db
    .updateTable("artifact")
    .set({ extras: JSON.stringify({ youtubeId }) })
    .where("id", "=", "artifact_01m9nx1hnvfgv93rjbz3mqda7p")
    .execute();
  await saveMachineTranscript(
    { db, now: () => new Date("2026-12-13T00:00:00Z") },
    {
      youtubeId,
      audioSource: "youtube",
      engine: "worker",
      model: "example",
      segments: [{ start: 0, text: "Call the roll, please." }],
    },
  );
  const empty = await search(db, { ...scope, query: "unicorns" });
  expect(empty.total).toBe(0);
  expect(empty.coverage).toEqual({
    bodyId: bcc,
    meetings: 1,
    agendaItems: 1,
    minutesTitles: 1,
    transcripts: 1,
  });
});
