import type { Db } from "@pma/db";
import { createTestDatabase } from "@pma/db/testing";
import type { Clock, PluginFetch } from "@pma/source-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runArchiveLookups } from "./wayback.ts";

const PDF = "https://city.example.gov/agenda.pdf";
const KNOWN = "https://city.example.gov/minutes.pdf";
const VIDEO = "https://www.youtube.com/watch?v=abc";
const NOW = new Date("2026-12-14T12:00:00Z");

let db: Db;
let dispose: () => Promise<void>;
let saved: { url: string; auth: string | null }[];
/** URLs the Wayback Machine has. */
let snapshots: Set<string>;

const network: PluginFetch = (input, init) => {
  const url = String(input);
  if (url.startsWith("https://archive.org/wayback/available")) {
    const target = new URL(url).searchParams.get("url") ?? "";
    return Promise.resolve(
      Response.json({
        archived_snapshots: snapshots.has(target)
          ? {
              closest: {
                available: true,
                url: `http://web.archive.org/web/2026/${target}`,
              },
            }
          : {},
      }),
    );
  }
  if (url === "https://web.archive.org/save" && init?.method === "POST") {
    const body = new URLSearchParams(String(init.body));
    const auth = new Headers(init.headers).get("authorization");
    saved.push({ url: body.get("url") ?? "", auth });
    return Promise.resolve(
      Response.json({ url: body.get("url"), job_id: "spn2-1" }),
    );
  }
  return Promise.resolve(new Response(null, { status: 404 }));
};

/** A clock whose waits end at once. */
const clock: Clock = { now: () => 0, sleep: () => Promise.resolve() };

/**
 * Adds links to check.
 * @param urls The links, with their status.
 */
async function addLinks(urls: [string, "ok" | "broken"][]): Promise<void> {
  await db
    .insertInto("link_check")
    .values(urls.map(([url, status]) => ({ url, status })))
    .execute();
}

/**
 * Reads a link's archive columns.
 * @param url The link.
 * @returns Its row.
 */
async function row(url: string) {
  return await db
    .selectFrom("link_check")
    .select(["archive_url", "archive_checked_at", "archive_requested_at"])
    .where("url", "=", url)
    .executeTakeFirstOrThrow();
}

beforeEach(async () => {
  ({ db, dispose } = await createTestDatabase());
  saved = [];
  snapshots = new Set([KNOWN]);
});

afterEach(async () => {
  await dispose();
});

describe("runArchiveLookups", () => {
  it("links snapshots for working links, and asks for saves of the rest", async () => {
    await addLinks([
      [PDF, "ok"],
      [KNOWN, "ok"],
      [VIDEO, "ok"],
    ]);
    const summary = await runArchiveLookups({ db, fetch: network, clock }, NOW);
    expect(summary).toMatchObject({ archived: 1, saveRequests: 1 });
    expect(saved).toStrictEqual([{ url: PDF, auth: null }]);
    expect((await row(KNOWN)).archive_url).toBe(
      `https://web.archive.org/web/2026/${KNOWN}`,
    );
    expect(await row(PDF)).toMatchObject({
      archive_url: null,
      archive_requested_at: NOW.toISOString(),
    });
    // Recordings are never sent to Save Page Now.
    expect((await row(VIDEO)).archive_requested_at).toBe(null);
  });

  it("looks again a day after a save, and asks only once", async () => {
    await addLinks([[PDF, "ok"]]);
    await runArchiveLookups({ db, fetch: network, clock }, NOW);
    const soon = new Date(NOW.getTime() + 3_600_000);
    expect(
      (await runArchiveLookups({ db, fetch: network, clock }, soon))
        .saveRequests,
    ).toBe(0);
    snapshots.add(PDF);
    const nextDay = new Date(NOW.getTime() + 86_400_000 + 1);
    const summary = await runArchiveLookups(
      { db, fetch: network, clock },
      nextDay,
    );
    expect(summary).toMatchObject({ archived: 1, saveRequests: 0 });
    expect(saved).toHaveLength(1);
  });
});

describe("runArchiveLookups, limits", () => {
  it("stops at the save limit and uses archive.org keys when set", async () => {
    const urls = ["a", "b", "c", "d"].map((n): [string, "ok"] => [
      `https://city.example.gov/${n}.pdf`,
      "ok",
    ]);
    await addLinks(urls);
    const summary = await runArchiveLookups({ db, fetch: network, clock }, NOW);
    expect(summary.saveRequests).toBe(3);
    expect((await row(urls[3]![0])).archive_checked_at).toBe(null);
    await runArchiveLookups(
      { db, fetch: network, archiveKeys: "key:secret", clock },
      NOW,
    );
    expect(saved.at(-1)).toStrictEqual({
      url: urls[3]![0],
      auth: "LOW key:secret",
    });
  });

  it("doesn't ask for saves of broken links", async () => {
    await addLinks([[PDF, "broken"]]);
    expect(
      (await runArchiveLookups({ db, fetch: network, clock }, NOW))
        .saveRequests,
    ).toBe(0);
  });
});
