/**
 * Counts for the admin panels and their Overview tiles (issue #144): the
 * Internet Archive backlog, and how much content the site holds.
 */
import type { Db } from "./index.ts";

/** How many published links have an Internet Archive copy. */
export interface ArchiveSummary {
  /** Links the site has published and checks. */
  links: number;
  /** Links with an archived copy. */
  archived: number;
  /** Links still without one. */
  backlog: number;
  /** Links whose save was asked for and hasn't shown up yet. */
  savesWaiting: number;
  /** Links whose last save request failed. */
  saveErrors: number;
}

/**
 * Counts the Internet Archive backlog.
 * @param db The database.
 * @returns The counts.
 */
export async function getArchiveSummary(db: Db): Promise<ArchiveSummary> {
  const row = await db
    .selectFrom("link_check")
    .select((eb) => [
      eb.fn.countAll<number>().as("links"),
      eb.fn.count<number>("archive_url").as("archived"),
      eb.fn
        .sum<number>(
          eb
            .case()
            .when(
              eb.and([
                eb("archive_url", "is", null),
                eb("archive_requested_at", "is not", null),
              ]),
            )
            .then(1)
            .else(0)
            .end(),
        )
        .as("savesWaiting"),
      eb.fn
        .sum<number>(
          eb
            .case()
            .when(
              eb.and([
                eb("archive_url", "is", null),
                eb("archive_save_error", "is not", null),
              ]),
            )
            .then(1)
            .else(0)
            .end(),
        )
        .as("saveErrors"),
    ])
    .executeTakeFirstOrThrow();
  const links = Number(row.links);
  const archived = Number(row.archived);
  return {
    links,
    archived,
    backlog: links - archived,
    savesWaiting: Number(row.savesWaiting ?? 0),
    saveErrors: Number(row.saveErrors ?? 0),
  };
}

/** How much the site holds, for the Content panel. */
export interface ContentCounts {
  places: number;
  bodies: number;
  meetings: number;
  people: number;
  press: number;
}

/**
 * Counts one table's rows.
 * @param db The database.
 * @param table The table.
 * @returns The count.
 */
async function countRows(
  db: Db,
  table: "jurisdiction" | "body" | "meeting" | "person" | "press_item",
): Promise<number> {
  const row = await db
    .selectFrom(table)
    .select((eb) => eb.fn.countAll<number>().as("n"))
    .executeTakeFirstOrThrow();
  return Number(row.n);
}

/**
 * Counts the places, bodies, meetings, people and press items.
 * @param db The database.
 * @returns The counts.
 */
export async function getContentCounts(db: Db): Promise<ContentCounts> {
  const [places, bodies, meetings, people, press] = await Promise.all([
    countRows(db, "jurisdiction"),
    countRows(db, "body"),
    countRows(db, "meeting"),
    countRows(db, "person"),
    countRows(db, "press_item"),
  ]);
  return { places, bodies, meetings, people, press };
}
