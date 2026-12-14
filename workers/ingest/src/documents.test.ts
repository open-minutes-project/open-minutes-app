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
 * @returns Their hashes, sizes and types.
 */
async function versionsAt(url: string) {
  return await h.db
    .selectFrom("artifact_version")
    .select(["content_hash", "byte_size", "media_type"])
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

describe("document checks", () => {
  it("fingerprints each document and keeps nothing", async () => {
    serveDocument(h, AGENDA, "%PDF agenda");
    await importDecember();
    const [version] = await versionsAt(AGENDA);
    expect(version).toMatchObject({
      byte_size: 11,
      media_type: "application/pdf",
      content_hash: expect.stringMatching(/^[0-9a-f]{64}$/u),
    });
    const kept = await h.db
      .selectFrom("artifact_version")
      .select("r2_key")
      .where("r2_key", "is not", null)
      .execute();
    expect(kept).toStrictEqual([]);
  });

  it("never downloads recordings", async () => {
    await importDecember();
    const video = await h.db
      .selectFrom("artifact_version")
      .select(["content_hash"])
      .where("source_url", "like", "https://www.youtube.com/%")
      .executeTakeFirstOrThrow();
    expect(video).toStrictEqual({ content_hash: null });
  });

  it("refuses a web page served in place of a PDF", async () => {
    serveDocument(h, AGENDA, "<html>Not found</html>", "text/html");
    await importDecember();
    expect(await versionsAt(AGENDA)).toMatchObject([{ content_hash: null }]);
  });
});

describe("document checks, versions", () => {
  it("adds a version when the bytes at a URL change", async () => {
    serveDocument(h, MINUTES, "%PDF draft minutes");
    await importDecember();
    serveDocument(h, MINUTES, "%PDF corrected minutes");
    const again = await importDecember(afterRecheck());
    expect(again.versionsAdded).toBe(1);
    const versions = await versionsAt(MINUTES);
    expect(versions).toHaveLength(2);
    expect(versions[0]?.content_hash).not.toBe(versions[1]?.content_hash);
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
    expect(again).toMatchObject({ versionsAdded: 0 });
  });

  it("fingerprints a document that was missing on an earlier run", async () => {
    await importDecember();
    serveDocument(h, AGENDA, "%PDF agenda");
    const again = await importDecember();
    expect(again.versionsAdded).toBe(1);
    const versions = await versionsAt(AGENDA);
    expect(versions.map((v) => v.content_hash === null)).toStrictEqual([
      true,
      false,
    ]);
  });

  it("downloads nothing on a replay", async () => {
    const first = await importDecember();
    serveDocument(h, AGENDA, "%PDF agenda");
    const replay = await replayImport(h.deps(), first.runId);
    expect(replay).toMatchObject({ status: "succeeded", versionsAdded: 0 });
    expect(await versionsAt(AGENDA)).toMatchObject([{ content_hash: null }]);
  });
});
