import { getMeeting, listProblemLinks } from "@pma/db";
import { RobotsDisallowedError, type PluginFetch } from "@pma/source-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { checkLink, RECHECK_LINK_MS, runLinkChecks } from "./links.ts";
import { runImport } from "./run.ts";
import { createHarness, DECEMBER, type Harness } from "./test-harness.ts";

const AGENDA = "https://meetings.example.gov/files/2026-12-01-agenda.pdf";
const PRIMEGOV =
  "https://x.primegov.com/Public/CompiledDocument?meetingTemplateId=1&compileOutputType=1";
const VIDEO = "https://www.youtube.com/watch?v=exampleVideo";

let h: Harness;
/** URL → status the fake network answers; anything else is 200. */
let statuses: Map<string, number>;
let requested: string[];

const network: PluginFetch = (input) => {
  const url = String(input);
  requested.push(url);
  if (url.startsWith("https://archive.org/wayback/")) {
    const target = new URL(url).searchParams.get("url");
    return Promise.resolve(
      Response.json({
        archived_snapshots: {
          closest: {
            available: true,
            url: `http://web.archive.org/web/2026/${target}`,
          },
        },
      }),
    );
  }
  const oembed = url.startsWith("https://www.youtube.com/oembed")
    ? new URL(url).searchParams.get("url")
    : null;
  const status = statuses.get(oembed ?? url) ?? 200;
  return Promise.resolve(new Response(null, { status }));
};

/**
 * A network whose robots.txt refuses everything.
 * @param input The URL.
 * @returns A rejection.
 */
const refused: PluginFetch = (input) =>
  Promise.reject(new RobotsDisallowedError(String(input)));

/**
 * A network that redirects everything to one new URL.
 * @returns The redirected response.
 */
const moved: PluginFetch = () => {
  const response = new Response(null, { status: 200 });
  Object.defineProperty(response, "url", {
    value: "https://new.example.gov/a.pdf",
  });
  return Promise.resolve(response);
};

/**
 * A network that redirects each method to its own URL.
 * @param head Where HEAD ends up.
 * @param get Where GET ends up.
 * @returns The network.
 */
function redirects(head: string, get: string): PluginFetch {
  return (_input, init) => {
    const response = new Response(null, { status: 200 });
    const value = init?.method === "HEAD" ? head : get;
    Object.defineProperty(response, "url", { value });
    return Promise.resolve(response);
  };
}

beforeEach(async () => {
  h = await createHarness();
  statuses = new Map();
  requested = [];
  await runImport(h.deps(), {
    sourceId: h.sourceId,
    trigger: "manual",
    range: DECEMBER,
  });
});

afterEach(async () => {
  await h.dispose();
});

/**
 * Runs the link checks at a time.
 * @param at UTC ISO 8601; the fixture's time by default.
 * @returns How it went.
 */
async function check(at = h.now) {
  return await runLinkChecks({
    db: h.db,
    fetch: network,
    now: () => new Date(at),
  });
}

/**
 * A time a recheck later.
 * @param n How many recheck intervals after the fixture's time.
 * @returns UTC ISO 8601.
 */
function later(n: number): string {
  const ms = Date.parse(h.now) + n * (RECHECK_LINK_MS + 60_000);
  return new Date(ms).toISOString();
}

describe("runLinkChecks", () => {
  it("checks every artifact's current link and records it as ok", async () => {
    const summary = await check();
    expect(summary.checked).toBeGreaterThan(5);
    const rows = await h.db
      .selectFrom("link_check")
      .select(["status", "checked_at"])
      .where("status", "!=", "ok")
      .execute();
    expect(rows).toStrictEqual([]);
  });

  it("doesn't check a link again until it's due", async () => {
    await check();
    requested = [];
    expect((await check()).checked).toBe(0);
    expect(requested).toStrictEqual([]);
  });

  it("marks a link broken after two failed checks, with its snapshot", async () => {
    statuses.set(AGENDA, 404);
    const first = await check();
    expect(first.archived).toBe(first.checked);
    expect(await listProblemLinks(h.db)).toStrictEqual([]);
    const second = await check(later(1));
    expect(second).toMatchObject({ broken: 1, archived: 0 });
    const [problem] = await listProblemLinks(h.db);
    expect(problem).toMatchObject({
      url: AGENDA,
      status: "broken",
      httpStatus: 404,
      archiveUrl: `https://web.archive.org/web/2026/${AGENDA}`,
      artifact: { type: "agenda" },
    });
  });

  it("flags a removed YouTube video through oEmbed", async () => {
    statuses.set(VIDEO, 404);
    await check();
    await check(later(1));
    const problems = await listProblemLinks(h.db);
    expect(problems.map((p) => [p.artifact.type, p.status])).toStrictEqual([
      ["video", "broken"],
    ]);
  });
});

describe("runLinkChecks, broken links", () => {
  it("shows a broken link's status on the meeting page data", async () => {
    statuses.set(AGENDA, 410);
    await check();
    await check(later(1));
    const [problem] = await listProblemLinks(h.db);
    const meeting = await getMeeting(h.db, String(problem?.meeting.id));
    const agenda = meeting?.artifacts.find((a) => a.type === "agenda");
    expect(agenda?.versions[0]?.link).toMatchObject({ status: "broken" });
  });

  it("recovers a link that answers again", async () => {
    statuses.set(AGENDA, 404);
    await check();
    await check(later(1));
    statuses.delete(AGENDA);
    await check(later(2));
    expect(await listProblemLinks(h.db)).toStrictEqual([]);
  });
});

describe("runLinkChecks, slow sites", () => {
  it("ends within Cloudflare's 15 minutes, with time for the lookups", async () => {
    let minutes = 0;
    const slow: PluginFetch = (input, init) => {
      minutes += 2;
      return network(input, init);
    };
    const summary = await runLinkChecks({
      db: h.db,
      fetch: slow,
      clock: { now: () => minutes * 60_000, sleep: () => Promise.resolve() },
      now: () => new Date(h.now),
    });
    expect(summary).toMatchObject({ checked: 3, archived: 3 });
    expect(minutes).toBe(12);
  });
});

describe("checkLink", () => {
  it("treats a server error or a robots.txt refusal as unknown, not broken", async () => {
    statuses.set(AGENDA, 503);
    expect(await checkLink(network, AGENDA)).toMatchObject({
      outcome: "unknown",
      httpStatus: 503,
    });
    expect(await checkLink(refused, AGENDA)).toMatchObject({
      outcome: "unknown",
      detail: "The site's robots.txt doesn't allow checking it",
    });
  });

  it("reports where a moved link ends up", async () => {
    expect(await checkLink(moved, AGENDA)).toStrictEqual({
      outcome: "ok",
      httpStatus: 200,
      finalUrl: "https://new.example.gov/a.pdf",
    });
  });
});

describe("checkLink on redirects", () => {
  it("trusts GET when HEAD is sent to a PrimeGov error page", async () => {
    const fetch = redirects(
      "https://x.primegov.com/Errors/NotFound",
      "https://pgwest.blob.core.windows.net/x/Minutes.pdf?sig=temporary",
    );
    expect(await checkLink(fetch, PRIMEGOV)).toStrictEqual({
      outcome: "ok",
      httpStatus: 200,
      finalUrl: null,
    });
  });

  it("finds a document gone when GET is sent to an error page too", async () => {
    const fetch = redirects(
      "https://x.primegov.com/Errors/NotFound",
      "https://x.primegov.com/Public/PublishedDocumentError",
    );
    expect(await checkLink(fetch, PRIMEGOV)).toMatchObject({
      outcome: "gone",
      httpStatus: 200,
    });
  });

  it("doesn't count a dropped fragment as a move", async () => {
    const page = "https://meetings.example.gov/2026-12-01";
    expect(
      await checkLink(redirects(page, page), `${page}#agenda`),
    ).toMatchObject({ outcome: "ok", finalUrl: null });
  });
});
