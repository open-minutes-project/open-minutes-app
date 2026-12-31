/**
 * Reports that a record's link opens the wrong thing (ADR 0028): what can be
 * reported, and what a reviewer needs to decide.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type { ArtifactType, LinkStatus, MinutesStage } from "./schema.ts";

/** What can be wrong with a link. */
export const LINK_PROBLEMS = [
  "broken",
  "other_meeting",
  "other_record",
  "other",
] as const;

export type LinkProblem = (typeof LINK_PROBLEMS)[number];

/** A `link` proposal's changes. */
export interface LinkReport {
  artifactId: string;
  problem: LinkProblem;
  /** The right address, if the person gave one. */
  url: string | null;
}

/** A record whose link can be reported, as it is now. */
export interface ReportableLink {
  artifactId: string;
  meetingId: string;
  type: ArtifactType;
  title: string | null;
  stage: MinutesStage | null;
  url: string;
  /** What link checks last found. */
  check: {
    status: LinkStatus;
    checkedAt: string | null;
    detail: string | null;
    /** Whether a check was asked for and hasn't run. */
    waiting: boolean;
  } | null;
}

/**
 * Finds a record whose link can be reported. A transcript shown on the page
 * can't be: its text was made or read from that address.
 * @param db The database.
 * @param artifactId The record.
 * @returns The record and its current link, or undefined.
 */
export async function getReportableLink(
  db: Db,
  artifactId: string,
): Promise<ReportableLink | undefined> {
  const row = await db
    .selectFrom("artifact as a")
    .innerJoin("artifact_version as v", "v.artifact_id", "a.id")
    .leftJoin("transcript as t", "t.artifact_id", "a.id")
    .leftJoin("link_check as c", "c.url", "v.source_url")
    .select([
      "a.id as artifactId",
      "a.meeting_id as meetingId",
      "a.type",
      "a.title",
      "v.stage",
      "v.source_url as url",
      "c.status",
      "c.checked_at as checkedAt",
      "c.detail",
      "c.requested_at as requestedAt",
    ])
    .where("a.id", "=", artifactId)
    .where("t.artifact_id", "is", null)
    .orderBy("v.retrieved_at", "desc")
    .orderBy("v.created_at", "desc")
    .orderBy("v.id", "desc")
    .executeTakeFirst();
  if (!row) return undefined;
  const { status, checkedAt, detail, requestedAt, ...link } = row;
  return {
    ...link,
    check: status
      ? { status, checkedAt, detail, waiting: requestedAt !== null }
      : null,
  };
}

/**
 * Asks for a link to be checked before the others.
 * @param db The database.
 * @param url An address the site already links to, never a suggested one.
 * @param now The time, ISO 8601.
 * @returns Nothing.
 */
export async function requestLinkCheck(
  db: Db,
  url: string,
  now: string,
): Promise<void> {
  await db
    .insertInto("link_check")
    .values({ url, requested_at: now })
    .onConflict((oc) => oc.column("url").doUpdateSet({ requested_at: now }))
    .execute();
}

/** Sites that host meeting records for many governments, with subdomains. */
const RECORD_HOSTS = [
  "archive.org",
  "boardbook.org",
  "boarddocs.com",
  "civicclerk.com",
  "civicplus.com",
  "civicweb.net",
  "diligent.com",
  "granicus.com",
  "iqm2.com",
  "legistar.com",
  "novusagenda.com",
  "primegov.com",
  "swagit.com",
  "youtu.be",
  "youtube.com",
  "zoom.us",
];

/** `.gov` and `.mil`, and the `.us` names kept for governments in a state. */
const GOVERNMENT_HOST = /\.(?:gov|mil|[a-z]{2}\.us)$/u;

/**
 * Whether an address is on a government's site, a known meeting site, or a
 * site the archive already links records on. Reads only the address and our
 * own records: nothing is requested.
 * @param db The database.
 * @param url An `https` address.
 * @returns False when a reviewer should look closely.
 */
export async function isKnownRecordSite(db: Db, url: string): Promise<boolean> {
  const { hostname, port, protocol } = new URL(url);
  if (protocol !== "https:" || port !== "") return false;
  if (GOVERNMENT_HOST.test(hostname)) return true;
  if (RECORD_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`))) {
    return true;
  }
  // A range, so it uses the index on addresses: "0" sorts just after "/".
  const { rows } = await sql<{ found: number }>`
    SELECT 1 AS found FROM artifact_version
    WHERE source_url >= ${`https://${hostname}/`}
      AND source_url < ${`https://${hostname}0`}
    LIMIT 1
  `.execute(db);
  return rows.length > 0;
}
