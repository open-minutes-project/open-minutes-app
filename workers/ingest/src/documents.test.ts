import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { replayImport, runImport } from "./run.ts";
import {
  createHarness,
  DECEMBER,
  serveDocument,
  type Harness,
} from "./test-harness.ts";
import { RECHECK_MS } from "./upsert-versions.ts";

const AGENDA = "https://meetings.example.gov/files/2026-12-01-agenda.pdf";
const MINUTES = "https://meetings.example.gov/files/2026-12-01-minutes.pdf";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

afterEach(async () => {
  await h.dispose();
});

/**
 * Runs a manual import of December.
 * @param at When it runs; the fixture's time by default.
 * @returns The run's summary.
 */
async function importDecember(at = h.now) {
  return await runImport(
    { ...h.deps(), now: () => new Date(at) },
    { sourceId: h.sourceId, trigger: "manual", range: DECEMBER },
  );
}

/**
 * Lists the versions recorded for a URL, oldest first.
 * @param url Where the artifact is published.
 * @returns Their hashes, sizes and copies.
 */
async function versionsAt(url: string) {
  return await h.db
    .selectFrom("artifact_version")
    .select(["content_hash", "byte_size", "r2_key", "media_type"])
    .where("source_url", "=", url)
    .orderBy("created_at")
    .execute();
}

/**
 * A time after the recheck window.
 * @returns UTC ISO 8601.
 */
function afterRecheck(): string {
  return new Date(Date.parse(h.now) + RECHECK_MS).toISOString();
}

describe("document cache", () => {
  it("keeps a copy of each document in R2, keyed by its hash", async () => {
    serveDocument(h, AGENDA, "%PDF agenda");
    const summary = await importDecember();
    const [version] = await versionsAt(AGENDA);
    expect(version).toMatchObject({
      byte_size: 11,
      media_type: "application/pdf",
    });
    expect(version?.r2_key).toBe(`sha256/${version?.content_hash}`);
    const stored = h.documents.get(String(version?.r2_key));
    expect(new TextDecoder().decode(stored?.bytes)).toBe("%PDF agenda");
    expect(stored?.contentType).toBe("application/pdf");
    expect(summary).toMatchObject({ documentsStored: 1, bytesStored: 11 });
    const run = await h.db
      .selectFrom("import_run")
      .select(["documents_stored", "bytes_stored"])
      .where("id", "=", summary.runId)
      .executeTakeFirstOrThrow();
    expect(run).toStrictEqual({ documents_stored: 1, bytes_stored: 11 });
  });

  it("stores identical bytes once, however many documents share them", async () => {
    serveDocument(h, AGENDA, "%PDF same");
    serveDocument(h, MINUTES, "%PDF same");
    const summary = await importDecember();
    expect(summary).toMatchObject({ documentsStored: 1, bytesStored: 9 });
  });

  it("never downloads recordings", async () => {
    await importDecember();
    const video = await h.db
      .selectFrom("artifact_version")
      .select(["content_hash", "r2_key"])
      .where("source_url", "like", "https://www.youtube.com/%")
      .executeTakeFirstOrThrow();
    expect(video).toStrictEqual({ content_hash: null, r2_key: null });
  });

  it("refuses a web page served in place of a PDF", async () => {
    serveDocument(h, AGENDA, "<html>Not found</html>", "text/html");
    const summary = await importDecember();
    expect(await versionsAt(AGENDA)).toMatchObject([{ r2_key: null }]);
    expect(summary.documentsStored).toBe(0);
  });
});

describe("document cache, versions", () => {
  it("adds a version when the bytes at a URL change, keeping the old copy", async () => {
    serveDocument(h, MINUTES, "%PDF draft minutes");
    await importDecember();
    serveDocument(h, MINUTES, "%PDF corrected minutes");
    const again = await importDecember(afterRecheck());
    expect(again.versionsAdded).toBe(1);
    const versions = await versionsAt(MINUTES);
    expect(versions).toHaveLength(2);
    expect(versions[0]?.content_hash).not.toBe(versions[1]?.content_hash);
    expect(versions.every((v) => h.documents.has(String(v.r2_key)))).toBe(true);
  });

  it("doesn't download an unchanged document again before the recheck", async () => {
    serveDocument(h, MINUTES, "%PDF draft minutes");
    await importDecember();
    serveDocument(h, MINUTES, "%PDF corrected minutes");
    const again = await importDecember();
    expect(again.versionsAdded).toBe(0);
    expect(await versionsAt(MINUTES)).toHaveLength(1);
  });

  it("adds no version when a recheck finds the same bytes", async () => {
    serveDocument(h, AGENDA, "%PDF agenda");
    await importDecember();
    const again = await importDecember(afterRecheck());
    expect(again).toMatchObject({ versionsAdded: 0, documentsStored: 0 });
  });

  it("copies a document that was missing on an earlier run", async () => {
    await importDecember();
    serveDocument(h, AGENDA, "%PDF agenda");
    const again = await importDecember();
    expect(again.versionsAdded).toBe(1);
    const versions = await versionsAt(AGENDA);
    expect(versions.map((v) => v.r2_key === null)).toStrictEqual([true, false]);
  });

  it("downloads nothing on a replay", async () => {
    const first = await importDecember();
    serveDocument(h, AGENDA, "%PDF agenda");
    const replay = await replayImport(h.deps(), first.runId);
    expect(replay).toMatchObject({ status: "succeeded", documentsStored: 0 });
  });
});
