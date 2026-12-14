/**
 * Link-health checks: which published URLs to check, what each check
 * found, and the broken links an admin should look at. Keyed by URL, so any
 * kind of link can be checked; artifacts' current URLs are queued today.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type { ArtifactType, LinkStatus } from "./schema.ts";

/** A link fails this many checks in a row before it counts as broken. */
export const BROKEN_AFTER = 2;

/** What one check of a URL found. */
export type LinkCheckResult =
  /** It answers, at `finalUrl` if it redirected elsewhere. */
  | { outcome: "ok"; httpStatus: number; finalUrl: string | null }
  /** It's gone: a 4xx, or a page that says the item was removed. */
  | { outcome: "gone"; httpStatus: number | null; detail: string }
  /** No answer this time (5xx, network error, or robots.txt): try later. */
  | { outcome: "unknown"; httpStatus: number | null; detail: string };

/**
 * Adds every artifact's current URL to the links to check, leaving ones
 * already there.
 * @param db The database.
 * @returns Nothing.
 */
export async function queueArtifactLinks(db: Db): Promise<void> {
  await sql`
    INSERT INTO link_check (url)
    SELECT DISTINCT v.source_url
    FROM artifact_version AS v
    WHERE v.id = (
      SELECT l.id FROM artifact_version AS l
      WHERE l.artifact_id = v.artifact_id
      ORDER BY l.retrieved_at DESC, l.created_at DESC
      LIMIT 1
    )
    ON CONFLICT (url) DO NOTHING
  `.execute(db);
}

/**
 * The links due a check: never checked first, then those checked longest
 * ago, up to a limit.
 * @param db The database.
 * @param checkedBefore UTC ISO 8601: links checked since then aren't due.
 * @param limit How many to return.
 * @returns URLs.
 */
export async function dueLinks(
  db: Db,
  checkedBefore: string,
  limit: number,
): Promise<string[]> {
  const rows = await db
    .selectFrom("link_check")
    .select("url")
    .where((eb) =>
      eb.or([
        eb("checked_at", "is", null),
        eb("checked_at", "<", checkedBefore),
      ]),
    )
    .orderBy(sql`checked_at IS NOT NULL`)
    .orderBy("checked_at")
    .limit(limit)
    .execute();
  return rows.map((r) => r.url);
}

/**
 * Records a check. A link that answers is ok (or moved, if it redirected
 * elsewhere); one that's gone on {@link BROKEN_AFTER} checks in a row is
 * broken; an unknown result changes nothing but the time and detail.
 * @param db The database.
 * @param url The link.
 * @param result What the check found.
 * @param now UTC ISO 8601.
 * @returns The link's status now.
 */
export async function recordLinkCheck(
  db: Db,
  url: string,
  result: LinkCheckResult,
  now: string,
): Promise<LinkStatus> {
  const row = await db
    .selectFrom("link_check")
    .select(["status", "failures"])
    .where("url", "=", url)
    .executeTakeFirstOrThrow();
  let set: Record<string, unknown>;
  if (result.outcome === "ok") {
    set = {
      status: result.finalUrl ? "moved" : "ok",
      final_url: result.finalUrl,
      detail: result.finalUrl ? `Redirects to ${result.finalUrl}` : null,
      failures: 0,
      last_ok_at: now,
    };
  } else if (result.outcome === "gone") {
    const failures = row.failures + 1;
    set = {
      status: failures >= BROKEN_AFTER ? "broken" : row.status,
      detail: result.detail,
      failures,
    };
  } else {
    set = { detail: result.detail };
  }
  await db
    .updateTable("link_check")
    .set({ ...set, http_status: result.httpStatus, checked_at: now })
    .where("url", "=", url)
    .execute();
  return (set.status as LinkStatus | undefined) ?? row.status;
}

/** A link whose Internet Archive lookup is due. */
export interface ArchiveLookup {
  url: string;
  status: LinkStatus;
  /** When a save was last asked for, if ever. */
  requestedAt: string | null;
}

/**
 * Links without an Internet Archive copy whose lookup is due: never looked
 * up, looked up before `lookedUpBefore`, or saved since the last lookup and
 * looked up before `savedLookupBefore` (a save takes a while to show).
 * @param db The database.
 * @param due When lookups are due.
 * @param due.lookedUpBefore UTC ISO 8601.
 * @param due.savedLookupBefore UTC ISO 8601, later than `lookedUpBefore`.
 * @param limit How many to return.
 * @returns The links, never-looked-up first.
 */
export async function dueArchiveLookups(
  db: Db,
  due: { lookedUpBefore: string; savedLookupBefore: string },
  limit: number,
): Promise<ArchiveLookup[]> {
  return await db
    .selectFrom("link_check")
    .select(["url", "status", "archive_requested_at as requestedAt"])
    .where("archive_url", "is", null)
    .where((eb) =>
      eb.or([
        eb("archive_checked_at", "is", null),
        eb("archive_checked_at", "<", due.lookedUpBefore),
        eb.and([
          eb("archive_requested_at", ">=", eb.ref("archive_checked_at")),
          eb("archive_checked_at", "<", due.savedLookupBefore),
        ]),
      ]),
    )
    .orderBy("archive_checked_at")
    .orderBy("created_at")
    .limit(limit)
    .execute();
}

/**
 * Records an Internet Archive lookup.
 * @param db The database.
 * @param url The link.
 * @param lookup What it found.
 * @param lookup.archiveUrl The snapshot found, or null.
 * @param lookup.requested Whether a save was asked for just now.
 * @param lookup.saveError Why a save request was refused, if one was.
 * @param now UTC ISO 8601.
 * @returns Nothing.
 */
export async function recordArchiveLookup(
  db: Db,
  url: string,
  lookup: {
    archiveUrl: string | null;
    requested: boolean;
    saveError?: string | null;
  },
  now: string,
): Promise<void> {
  await db
    .updateTable("link_check")
    .set({
      archive_url: lookup.archiveUrl,
      archive_checked_at: now,
      ...(lookup.requested ? { archive_requested_at: now } : {}),
      archive_save_error: lookup.saveError ?? null,
    })
    .where("url", "=", url)
    .execute();
}

/** A broken or moved link of an artifact, for the admin page. */
export interface ProblemLink {
  url: string;
  status: LinkStatus;
  httpStatus: number | null;
  detail: string | null;
  finalUrl: string | null;
  checkedAt: string | null;
  lastOkAt: string | null;
  archiveUrl: string | null;
  artifact: {
    id: string;
    type: ArtifactType;
    title: string | null;
  };
  meeting: { id: string; title: string; startAt: string; timeZone: string };
}

/**
 * Artifacts whose current link is broken or moved, broken first.
 * @param db The database.
 * @returns The links, newest meetings first within each status.
 */
export async function listProblemLinks(db: Db): Promise<ProblemLink[]> {
  const rows = await db
    .selectFrom("link_check as c")
    .innerJoin("artifact_version as v", "v.source_url", "c.url")
    .innerJoin("artifact as a", "a.id", "v.artifact_id")
    .innerJoin("meeting as m", "m.id", "a.meeting_id")
    .select([
      "c.url",
      "c.status",
      "c.http_status as httpStatus",
      "c.detail",
      "c.final_url as finalUrl",
      "c.checked_at as checkedAt",
      "c.last_ok_at as lastOkAt",
      "c.archive_url as archiveUrl",
      "a.id as artifactId",
      "a.type",
      "a.title as artifactTitle",
      "m.id as meetingId",
      "m.title as meetingTitle",
      "m.start_at as startAt",
      "m.time_zone as timeZone",
    ])
    .where("c.status", "in", ["broken", "moved"])
    .where(
      "v.id",
      "=",
      sql<string>`(SELECT l.id FROM artifact_version AS l WHERE l.artifact_id = a.id ORDER BY l.retrieved_at DESC, l.created_at DESC LIMIT 1)`,
    )
    .orderBy(sql`c.status = 'broken'`, "desc")
    .orderBy("m.start_at", "desc")
    .execute();
  return rows.map((r) => toProblemLink(r));
}

/**
 * Shapes a row of {@link listProblemLinks}.
 * @param r The row.
 * @returns The link.
 */
function toProblemLink(r: {
  url: string;
  status: LinkStatus;
  httpStatus: number | null;
  detail: string | null;
  finalUrl: string | null;
  checkedAt: string | null;
  lastOkAt: string | null;
  archiveUrl: string | null;
  artifactId: string;
  type: ArtifactType;
  artifactTitle: string | null;
  meetingId: string;
  meetingTitle: string;
  startAt: string;
  timeZone: string;
}): ProblemLink {
  return {
    url: r.url,
    status: r.status,
    httpStatus: r.httpStatus,
    detail: r.detail,
    finalUrl: r.finalUrl,
    checkedAt: r.checkedAt,
    lastOkAt: r.lastOkAt,
    archiveUrl: r.archiveUrl,
    artifact: {
      id: r.artifactId,
      type: r.type,
      title: r.artifactTitle,
    },
    meeting: {
      id: r.meetingId,
      title: r.meetingTitle,
      startAt: r.startAt,
      timeZone: r.timeZone,
    },
  };
}
