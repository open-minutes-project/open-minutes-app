import type { Db } from "./index.ts";
import { parseTypeId } from "./typeid.ts";

/** Where the visitor is: the record in the URL the search scope works from. */
export type NavPlace =
  | { kind: "jurisdiction"; id: string }
  | { kind: "body"; id: string }
  | { kind: "meeting"; id: string };

/** The sidebar's view of one jurisdiction: a short list, not every body. */
export interface NavContext {
  jurisdiction: { id: string; name: string };
  /** The body in view (a meeting's convening body), if any. */
  bodyId: string | null;
  /** Top-level bodies by name, up to the limit, always with the current one. */
  bodies: { id: string; name: string }[];
  /** Every body in the jurisdiction, subcommittees included. */
  total: number;
  /** The meeting in view, with its local calendar date (`YYYY-MM-DD`). */
  meeting: { id: string; date: string } | null;
}

/**
 * A meeting's calendar date where it was held.
 * @param startAt UTC ISO 8601.
 * @param timeZone IANA time zone.
 * @returns `YYYY-MM-DD`.
 */
function localDate(startAt: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(startAt));
}

/**
 * The body and jurisdiction a place belongs to.
 * @param db The database.
 * @param place The record in the URL.
 * @returns Their IDs, or `undefined` for an unknown or malformed ID.
 */
async function locate(
  db: Db,
  place: NavPlace,
): Promise<
  | {
      jurisdictionId: string;
      bodyId: string | null;
      meeting: NavContext["meeting"];
    }
  | undefined
> {
  if (!parseTypeId(place.id, place.kind)) return undefined;
  if (place.kind === "jurisdiction") {
    return { jurisdictionId: place.id, bodyId: null, meeting: null };
  }
  if (place.kind === "body") {
    const row = await db
      .selectFrom("body as b")
      .where("b.id", "=", place.id)
      .select(["b.id as bodyId", "b.jurisdiction_id as jurisdictionId"])
      .executeTakeFirst();
    return row && { ...row, meeting: null };
  }
  const row = await db
    .selectFrom("meeting_body as mb")
    .innerJoin("body as b", "b.id", "mb.body_id")
    .innerJoin("meeting as m", "m.id", "mb.meeting_id")
    .where("mb.meeting_id", "=", place.id)
    .orderBy("mb.position")
    .limit(1)
    .select([
      "b.id as bodyId",
      "b.jurisdiction_id as jurisdictionId",
      "m.start_at as startAt",
      "m.time_zone as timeZone",
    ])
    .executeTakeFirst();
  return (
    row && {
      jurisdictionId: row.jurisdictionId,
      bodyId: row.bodyId,
      meeting: { id: place.id, date: localDate(row.startAt, row.timeZone) },
    }
  );
}

/**
 * The sidebar's context for a page: its jurisdiction and a bounded list of
 * that jurisdiction's bodies, so the sidebar stays short however many bodies
 * the site holds.
 * @param db The database.
 * @param place The record in the URL.
 * @param limit Most bodies to list (the current body may make one more).
 * @returns The context, or `undefined` for an unknown or malformed ID.
 */
export async function getNavContext(
  db: Db,
  place: NavPlace,
  limit = 8,
): Promise<NavContext | undefined> {
  const found = await locate(db, place);
  if (!found) return undefined;
  const jurisdiction = await db
    .selectFrom("jurisdiction")
    .select(["id", "name"])
    .where("id", "=", found.jurisdictionId)
    .executeTakeFirst();
  if (!jurisdiction) return undefined;
  const inJurisdiction = db
    .selectFrom("body")
    .where("jurisdiction_id", "=", jurisdiction.id);
  const [listed, current, count] = await Promise.all([
    inJurisdiction
      .select(["id", "name"])
      .where("parent_id", "is", null)
      .where("dissolution_date", "is", null)
      .orderBy("name")
      .limit(limit)
      .execute(),
    found.bodyId
      ? inJurisdiction
          .select(["id", "name"])
          .where("id", "=", found.bodyId)
          .executeTakeFirst()
      : undefined,
    inJurisdiction
      .select((eb) => eb.fn.countAll<number>().as("total"))
      .executeTakeFirstOrThrow(),
  ]);
  const bodies =
    current && !listed.some((b) => b.id === current.id)
      ? [...listed, current].toSorted((a, b) => a.name.localeCompare(b.name))
      : listed;
  return {
    jurisdiction,
    bodyId: found.bodyId,
    bodies,
    total: Number(count.total),
    meeting: found.meeting,
  };
}
