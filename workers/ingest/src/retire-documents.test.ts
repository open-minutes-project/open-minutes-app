import { newTypeId, recordArtifactVersion } from "@pma/db";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { retireDocuments, type RetiringBucket } from "./retire-documents.ts";
import { runImport } from "./run.ts";
import { createHarness, DECEMBER, type Harness } from "./test-harness.ts";

const VTT = "WEBVTT\n\n00:00:03.000 --> 00:00:04.000\nMayor: Welcome.\n";

let h: Harness;
let objects: Map<string, string>;

/** An in-memory bucket over `objects`. */
const bucket: RetiringBucket = {
  get(key) {
    const value = objects.get(key);
    return Promise.resolve(
      value === undefined ? null : { text: () => Promise.resolve(value) },
    );
  },
  list({ limit }) {
    const keys = [...objects.keys()].slice(0, limit);
    return Promise.resolve({ objects: keys.map((key) => ({ key })) });
  },
  delete(keys) {
    for (const key of keys) objects.delete(key);
    return Promise.resolve();
  },
};

/**
 * Adds a transcript artifact whose only copy is a file in the bucket, as the
 * old cache left Zoom transcripts.
 * @returns The artifact's ID.
 */
async function storedTranscript(): Promise<string> {
  const meeting = await h.db
    .selectFrom("meeting")
    .select("id")
    .executeTakeFirstOrThrow();
  const artifactId = newTypeId("artifact");
  await h.db
    .insertInto("artifact")
    .values({
      id: artifactId,
      meeting_id: meeting.id,
      type: "transcript",
      origin: "platform_captions",
    })
    .execute();
  const version = await recordArtifactVersion(h.db, {
    artifactId,
    sourceUrl: "https://city.zoom.us/rec/share/x",
    retrievedAt: h.now,
    contentHash: "a".repeat(64),
  });
  await h.db
    .updateTable("artifact_version")
    .set({ r2_key: `sha256/${"a".repeat(64)}` })
    .where("id", "=", version.id)
    .execute();
  objects.set(`sha256/${"a".repeat(64)}`, VTT);
  return artifactId;
}

beforeEach(async () => {
  h = await createHarness();
  objects = new Map([["sha256/other", "%PDF agenda"]]);
  await runImport(h.deps(), {
    sourceId: h.sourceId,
    trigger: "manual",
    range: DECEMBER,
  });
});

afterEach(async () => {
  await h.dispose();
});

describe("retireDocuments", () => {
  it("saves stored transcripts as text, then empties the bucket", async () => {
    const artifactId = await storedTranscript();
    expect(await retireDocuments(h.db, bucket)).toStrictEqual({
      transcriptsSaved: 1,
      errors: [],
      objectsDeleted: 2,
      done: true,
    });
    const lines = await h.db
      .selectFrom("transcript")
      .select("segments")
      .where("artifact_id", "=", artifactId)
      .executeTakeFirstOrThrow();
    expect(JSON.parse(lines.segments)).toStrictEqual([
      [3000, "Mayor: Welcome."],
    ]);
    expect(objects.size).toBe(0);
    const keyed = await h.db
      .selectFrom("artifact_version")
      .select("id")
      .where("r2_key", "is not", null)
      .execute();
    expect(keyed).toStrictEqual([]);
  });

  it("deletes nothing while a stored transcript fails to read", async () => {
    await storedTranscript();
    const failing: RetiringBucket = {
      ...bucket,
      get: () => Promise.reject(new Error("R2 is down")),
    };
    const summary = await retireDocuments(h.db, failing);
    expect(summary).toMatchObject({ objectsDeleted: 0, done: false });
    expect(summary.errors).toHaveLength(1);
    expect(objects.size).toBe(2);
  });
});
