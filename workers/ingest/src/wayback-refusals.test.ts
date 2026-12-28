import type { Db } from "@pma/db";
import { createTestDatabase } from "@pma/db/testing";
import type { Clock, PluginFetch } from "@pma/source-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runArchiveLookups } from "./wayback.ts";

const PDF = "https://city.example.gov/agenda.pdf";
const NOW = new Date("2026-12-14T12:00:00Z");
const DAY_LATER = new Date(NOW.getTime() + 86_400_000 + 1);
const SAVE = "https://web.archive.org/save";

let db: Db;
let dispose: () => Promise<void>;
/** URLs Save Page Now accepted. */
let saved: string[];
/** URLs whose snapshot was looked up. */
let lookedUp: string[];
/** Time that passes only when something waits. */
let clock: Clock;
/** Each save request's time, in seconds into the run. */
let askedAt: number[];

/**
 * A network with no snapshots, where Save Page Now gives these answers first.
 * and then accepts everything.
 * @param answers Its answers, in order: an error to throw, or a response.
 * @returns The network.
 */
function answering(...answers: (Response | Error)[]): PluginFetch {
  return (input, init) => {
    const url = new URL(String(input));
    if (url.href !== SAVE) {
      lookedUp.push(url.searchParams.get("url") ?? "");
      return Promise.resolve(Response.json({ archived_snapshots: {} }));
    }
    askedAt.push(clock.now() / 1000);
    const answer = answers.shift();
    if (answer instanceof Error) return Promise.reject(answer);
    if (answer) return Promise.resolve(answer);
    saved.push(new URLSearchParams(String(init?.body)).get("url") ?? "");
    return Promise.resolve(Response.json({ job_id: "spn2-1" }));
  };
}

/**
 * Save Page Now's refusal when too many captures are running.
 * @param retryAfter The `Retry-After` header, if any.
 * @param status The HTTP status.
 * @returns The response.
 */
function sessionLimit(retryAfter?: string, status = 429): Response {
  return Response.json(
    { status: "error", status_ext: "error:user-session-limit" },
    { status, headers: retryAfter ? { "retry-after": retryAfter } : {} },
  );
}

/**
 * An error page.
 * @param status The HTTP status.
 * @returns The response.
 */
function down(status = 503): Response {
  return new Response("Sorry", { status });
}

/**
 * Runs the lookups with archive.org keys.
 * @param fetch The network.
 * @param now The current time.
 * @returns What they did.
 */
async function run(fetch: PluginFetch, now = NOW) {
  return await runArchiveLookups(
    { db, fetch, archiveKeys: "key:secret", clock },
    now,
  );
}

/**
 * Adds working links 00.pdf, 01.pdf and so on.
 * @param count How many.
 * @returns Their URLs.
 */
async function addDocuments(count: number): Promise<string[]> {
  const urls = Array.from(
    { length: count },
    (_, i) => `https://city.example.gov/${String(i).padStart(2, "0")}.pdf`,
  );
  await addLinks(...urls);
  return urls;
}

/**
 * Adds working links to check.
 * @param urls The links.
 */
async function addLinks(...urls: string[]): Promise<void> {
  await db
    .insertInto("link_check")
    .values(urls.map((url) => ({ url, status: "ok" as const })))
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
    .select([
      "archive_checked_at",
      "archive_requested_at",
      "archive_save_error",
    ])
    .where("url", "=", url)
    .executeTakeFirstOrThrow();
}

beforeEach(async () => {
  ({ db, dispose } = await createTestDatabase());
  saved = [];
  lookedUp = [];
  askedAt = [];
  let time = 0;
  clock = {
    now: () => time,
    sleep: (ms) => {
      time += ms;
      return Promise.resolve();
    },
  };
});

afterEach(async () => {
  await dispose();
});

describe("runArchiveLookups, spacing", () => {
  it("asks for at most three saves a minute, within the run's time", async () => {
    const urls = await addDocuments(30);
    const summary = await run(answering());
    expect(askedAt.slice(0, 4)).toStrictEqual([0, 20, 40, 60]);
    expect(askedAt.at(-1)).toBeLessThan(9 * 60);
    expect(summary).toMatchObject({ saveRequests: 27, errors: [] });
    expect((await row(urls[27]!)).archive_checked_at).toBe(null);
  });
});

describe("runArchiveLookups, rate limited", () => {
  it("waits as long as Retry-After asks, then asks again", async () => {
    await addDocuments(2);
    const summary = await run(answering(sessionLimit("300")));
    expect(askedAt).toStrictEqual([0, 300, 320]);
    expect(summary).toMatchObject({ saveRequests: 2, errors: [] });
  });

  it("waits a minute without Retry-After, even when refused with HTTP 200", async () => {
    await addDocuments(1);
    const summary = await run(answering(sessionLimit(undefined, 200)));
    expect(askedAt).toStrictEqual([0, 60]);
    expect(summary.saveRequests).toBe(1);
  });

  it("leaves the rest for the next run when the wait doesn't fit", async () => {
    const [first, second] = await addDocuments(2);
    const summary = await run(answering(sessionLimit("3600")));
    const message = "Save Page Now answered 429 (error:user-session-limit)";
    expect(askedAt).toStrictEqual([0]);
    expect(summary.errors).toStrictEqual([{ url: first, message }]);
    expect(await row(first!)).toMatchObject({
      archive_checked_at: NOW.toISOString(),
      archive_requested_at: null,
      archive_save_error: message,
    });
    expect((await row(second!)).archive_checked_at).toBe(null);
  });
});

describe("runArchiveLookups, refusals", () => {
  it("carries on after a 5xx or network error", async () => {
    await addDocuments(5);
    const summary = await run(
      answering(
        down(),
        new Error("connection reset"),
        Response.json({ job_id: "spn2-1" }),
        down(522),
      ),
    );
    expect(summary.saveRequests).toBe(2);
    expect(summary.errors.map((e) => e.message)).toStrictEqual([
      "Save Page Now answered 503",
      "connection reset",
      "Save Page Now answered 522",
    ]);
  });

  it("stops after three failures in a row", async () => {
    const urls = await addDocuments(4);
    const summary = await run(answering(down(), down(), down()));
    expect(summary.saveRequests).toBe(0);
    expect(summary.errors).toHaveLength(3);
    expect((await row(urls[3]!)).archive_checked_at).toBe(null);
  });

  it("stops at once when the keys are turned away", async () => {
    await addDocuments(2);
    const summary = await run(answering(down(401)));
    expect(askedAt).toHaveLength(1);
    expect(summary.errors).toHaveLength(1);
  });
});

describe("runArchiveLookups, the next day", () => {
  it("asks again a day after a refusal, not sooner", async () => {
    const [refused] = await addDocuments(1);
    await run(answering(down()));
    await run(answering(), new Date(NOW.getTime() + 3_600_000));
    expect(saved).toStrictEqual([]);
    await run(answering(), DAY_LATER);
    expect(saved).toStrictEqual([refused]);
    expect((await row(refused!)).archive_save_error).toBe(null);
  });

  it("looks for saves, then retries refusals, before new links", async () => {
    const [refused, asked] = await addDocuments(2);
    await run(answering(down()));
    await addLinks(PDF);
    lookedUp = [];
    await run(answering(), DAY_LATER);
    expect(lookedUp).toStrictEqual([asked, refused, PDF]);
  });
});
