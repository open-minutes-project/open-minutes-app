/**
 * Link-health checks (#31) for press coverage (#33): press items' URLs are
 * checked by the same job as artifacts', keyed by URL in `link_check`.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type { LinkStatus } from "./schema.ts";

/** A press item whose link is broken or moved, for the admin links page. */
export interface ProblemPressLink {
  url: string;
  status: LinkStatus;
  detail: string | null;
  finalUrl: string | null;
  lastOkAt: string | null;
  /** The admin's archived copy, else a snapshot the check found. */
  archiveUrl: string | null;
  pressItem: { id: string; headline: string; outlet: string };
}

/**
 * Adds every press item's URL to the links to check, leaving ones already
 * there.
 * @param db The database.
 * @returns Nothing.
 */
export async function queuePressLinks(db: Db): Promise<void> {
  // The WHERE keeps SQLite from reading ON CONFLICT as part of the SELECT.
  await sql`
    INSERT INTO link_check (url)
    SELECT url FROM press_item WHERE true
    ON CONFLICT (url) DO NOTHING
  `.execute(db);
}

/**
 * Press items whose link is broken or moved, broken first.
 * @param db The database.
 * @returns The links, newest articles first within each status.
 */
export async function listProblemPressLinks(
  db: Db,
): Promise<ProblemPressLink[]> {
  const rows = await db
    .selectFrom("link_check as c")
    .innerJoin("press_item as p", "p.url", "c.url")
    .select([
      "c.url",
      "c.status",
      "c.detail",
      "c.final_url as finalUrl",
      "c.last_ok_at as lastOkAt",
      "c.archive_url as foundArchiveUrl",
      "p.archive_url as savedArchiveUrl",
      "p.id",
      "p.headline",
      "p.outlet",
    ])
    .where("c.status", "in", ["broken", "moved"])
    .orderBy(sql`c.status = 'broken'`, "desc")
    .orderBy("p.published_on", "desc")
    .execute();
  return rows.map((r) => ({
    url: r.url,
    status: r.status,
    detail: r.detail,
    finalUrl: r.finalUrl,
    lastOkAt: r.lastOkAt,
    archiveUrl: r.savedArchiveUrl ?? r.foundArchiveUrl,
    pressItem: { id: r.id, headline: r.headline, outlet: r.outlet },
  }));
}
