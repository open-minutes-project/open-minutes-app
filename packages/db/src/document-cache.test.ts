import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  getCachedCopy,
  getDocumentStorage,
  getMeeting,
  newTypeId,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;
let artifactId: string;

const seeded = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const hash = "a".repeat(64);

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
  const meeting = await getMeeting(db, seeded);
  artifactId = meeting!.artifacts.find((a) => a.type === "agenda")!.id;
});

afterAll(async () => {
  await dispose();
});

/**
 * Records a cached version of the seeded agenda.
 * @param r2Key Where its copy is.
 * @param size Its bytes.
 * @returns The version's ID.
 */
async function addCopy(r2Key: string, size: number): Promise<string> {
  const id = newTypeId("artifact_version");
  await db
    .insertInto("artifact_version")
    .values({
      id,
      artifact_id: artifactId,
      source_url: `https://example.gov/${id}.pdf`,
      retrieved_at: "2026-12-13T00:00:00Z",
      media_type: "application/pdf",
      byte_size: size,
      content_hash: hash,
      r2_key: r2Key,
    })
    .execute();
  return id;
}

describe("getCachedCopy", () => {
  test("finds a version's copy", async () => {
    const id = await addCopy(`sha256/${hash}`, 100);
    expect(await getCachedCopy(db, id)).toStrictEqual({
      r2Key: `sha256/${hash}`,
      mediaType: "application/pdf",
      byteSize: 100,
      contentHash: hash,
    });
    const meeting = await getMeeting(db, seeded);
    const agenda = meeting!.artifacts.find((a) => a.id === artifactId)!;
    expect(agenda.versions.find((v) => v.id === id)?.cached).toBe(true);
  });

  test("returns nothing for a version without a copy, or a bad ID", async () => {
    const meeting = await getMeeting(db, seeded);
    const video = meeting!.artifacts.find((a) => a.type === "video")!;
    const uncached = video.versions[0]!;
    expect(uncached.cached).toBe(false);
    expect(await getCachedCopy(db, uncached.id)).toBeUndefined();
    expect(await getCachedCopy(db, "meeting_nope")).toBeUndefined();
  });
});

describe("getDocumentStorage", () => {
  test("counts each copy once, and recent growth from import runs", async () => {
    const before = await getDocumentStorage(db, "2026-12-01T00:00:00Z");
    await addCopy("sha256/shared", 40);
    await addCopy("sha256/shared", 40);
    const after = await getDocumentStorage(db, "2026-12-01T00:00:00Z");
    expect(after.documents - before.documents).toBe(1);
    expect(after.bytes - before.bytes).toBe(40);
    expect(after.recent).toStrictEqual({ documents: 0, bytes: 0 });
  });
});
