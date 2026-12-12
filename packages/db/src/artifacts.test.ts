import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { getMeeting, recordArtifactVersion, type Db } from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const seeded = "meeting_01m9nx1hnafqv8dves3c34zq0m";
let minutesId: string;
let videoId: string;

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
  const meeting = await getMeeting(db, seeded);
  minutesId = meeting!.artifacts.find((a) => a.type === "minutes")!.id;
  videoId = meeting!.artifacts.find((a) => a.type === "video")!.id;
});

afterAll(async () => {
  await dispose();
});

/**
 * Lists an artifact's versions, newest first.
 * @param artifactId The artifact.
 * @returns Its versions.
 */
async function versionsOf(artifactId: string) {
  const meeting = await getMeeting(db, seeded);
  return meeting!.artifacts.find((a) => a.id === artifactId)!.versions;
}

describe("recordArtifactVersion", () => {
  test("keeps the latest version when nothing changed", async () => {
    const [latest] = await versionsOf(minutesId);
    const result = await recordArtifactVersion(db, {
      artifactId: minutesId,
      sourceUrl: latest!.sourceUrl,
      retrievedAt: "2026-12-13T00:00:00Z",
      contentHash: latest!.contentHash,
      stage: "draft",
    });
    expect(result).toEqual({ id: latest!.id, created: false });
    expect(await versionsOf(minutesId)).toHaveLength(1);
  });

  test("approved minutes are a new version of the same artifact", async () => {
    const [draft] = await versionsOf(minutesId);
    const result = await recordArtifactVersion(db, {
      artifactId: minutesId,
      sourceUrl: draft!.sourceUrl,
      retrievedAt: "2026-12-20T00:00:00Z",
      contentHash: "a".repeat(64),
      stage: "approved",
    });
    expect(result.created).toBe(true);
    const versions = await versionsOf(minutesId);
    expect(versions.map((v) => v.stage)).toEqual(["approved", "draft"]);
    expect(versions[1]).toEqual(draft);
  });

  test("a re-hosted video is a new URL version", async () => {
    const result = await recordArtifactVersion(db, {
      artifactId: videoId,
      sourceUrl: "https://archive.org/details/example",
      retrievedAt: "2026-12-21T00:00:00Z",
    });
    expect(result.created).toBe(true);
    expect(await versionsOf(videoId)).toHaveLength(2);
  });

  test("only minutes take a stage", async () => {
    await expect(
      recordArtifactVersion(db, {
        artifactId: videoId,
        sourceUrl: "https://example.org/video",
        retrievedAt: "2026-12-22T00:00:00Z",
        stage: "draft",
      }),
    ).rejects.toThrow(/Only minutes/u);
  });
});

describe("recordArtifactVersion, unchanged retrievals", () => {
  test("a retrieval that didn't read the bytes isn't a change", async () => {
    const [latest] = await versionsOf(minutesId);
    const result = await recordArtifactVersion(db, {
      artifactId: minutesId,
      sourceUrl: latest!.sourceUrl,
      retrievedAt: "2026-12-20T01:00:00Z",
      stage: latest!.stage,
    });
    expect(result).toEqual({ id: latest!.id, created: false });
  });
});

describe("artifact versions are append-only", () => {
  test("rejects changing a recorded version", async () => {
    await expect(
      db
        .updateTable("artifact_version")
        .set({ content_hash: "b".repeat(64) })
        .where("artifact_id", "=", minutesId)
        .execute(),
    ).rejects.toThrow(/append-only/u);
  });

  test("rejects deleting a version", async () => {
    await expect(
      db
        .deleteFrom("artifact_version")
        .where("artifact_id", "=", minutesId)
        .execute(),
    ).rejects.toThrow(/append-only/u);
  });

  test("still lets the cache record its R2 key", async () => {
    await expect(
      db
        .updateTable("artifact_version")
        .set({ r2_key: "artifacts/example" })
        .where("artifact_id", "=", minutesId)
        .executeTakeFirst(),
    ).resolves.toMatchObject({ numUpdatedRows: 2n });
  });
});
