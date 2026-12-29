import { expect, test } from "vitest";

import {
  getMeeting,
  getMeetingTranscripts,
  newTypeId,
  saveTranscript,
  search,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

const meetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const now = new Date("2026-12-13T00:00:00Z");

/**
 * Adds a transcript artifact of the seeded video, with one version.
 * @param db The test database.
 * @returns The artifact and version IDs.
 */
async function addTranscript(
  db: Db,
): Promise<{ id: string; versionId: string }> {
  const id = newTypeId("artifact");
  const versionId = newTypeId("artifact_version");
  await db
    .insertInto("artifact")
    .values({
      id,
      meeting_id: meetingId,
      type: "transcript",
      title: "English captions",
      origin: "platform_captions",
      extras: JSON.stringify({ youtubeId: "WihTFpJ9XLA" }),
    })
    .execute();
  await db
    .insertInto("artifact_version")
    .values({
      id: versionId,
      artifact_id: id,
      source_url: "https://archive.org/download/item/item.en.vtt",
      retrieved_at: now.toISOString(),
      media_type: "text/vtt",
    })
    .execute();
  return { id, versionId };
}

test("meeting, transcript and search cite only the parsed version", async ({
  onTestFinished,
}) => {
  const { db, dispose } = await createTestDatabase();
  onTestFinished(dispose);
  const { id, versionId } = await addTranscript(db);
  await saveTranscript(db, {
    artifactId: id,
    versionId,
    segments: [{ start: 6080, text: "We will discuss the zymurgy ordinance." }],
  });

  // A newer file may already exist without parsed text. Cite only the
  // version that produced the passage, even in search results.
  await db
    .insertInto("artifact_version")
    .values({
      id: newTypeId("artifact_version"),
      artifact_id: id,
      source_url: "https://example.org/replacement.vtt",
      retrieved_at: "2026-12-16T00:00:00Z",
    })
    .execute();
  const found = await search(db, { query: "zymurgy" });
  const results = found.groups.flatMap((g) => g.results);

  const expected = {
    type: "transcript",
    origin: "platform_captions",
    versionId,
    sourceUrl: "https://archive.org/download/item/item.en.vtt",
    retrievedAt: now.toISOString(),
    stage: null,
    model: null,
    linkCheckedAt: null,
    contentCheckedAt: null,
  };
  expect(results[0]?.provenance).toEqual(expected);
  expect((await getMeetingTranscripts(db, meetingId))[0]?.provenance).toEqual(
    expected,
  );
  const record = (await getMeeting(db, meetingId))?.artifacts.find(
    (a) => a.id === id,
  );
  expect(record?.provenance).toEqual(expected);
  expect(record).not.toHaveProperty("sourceId");
});
