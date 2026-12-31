/** Naming the records that proposals are about, for pages and forms. */
import { parseTypeId } from "@pma/db";
import type { H3Event } from "h3";

/** Where a record lives on the site, and what to call it. */
export interface TargetSummary {
  label: string;
  path: string;
  /** The meeting's time zone, to show times in. */
  timeZone: string | null;
  /** Current values of the fields a proposal would change. */
  current: Record<string, unknown>;
}

/**
 * Names a meeting and gives its page and the fields a proposal may change.
 * @param event The current request.
 * @param id The meeting.
 * @returns Its summary; undefined when it's gone.
 */
async function describeMeeting(
  event: H3Event,
  id: string,
): Promise<TargetSummary | undefined> {
  const row = await useDb(event)
    .selectFrom("meeting")
    .select(["id", "title", "start_at", "time_zone", "status", "location"])
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return undefined;
  return {
    label: row.title,
    path: meetingPath({
      id: row.id,
      title: row.title,
      startAt: row.start_at,
      timeZone: row.time_zone,
    }),
    timeZone: row.time_zone,
    current: {
      title: row.title,
      status: row.status,
      start_at: row.start_at,
      location: row.location,
    },
  };
}

/**
 * Names a public body or place and gives its page.
 * @param event The current request.
 * @param table `body` or `jurisdiction`; undefined for anything else.
 * @param id Its TypeID.
 * @returns Its summary; undefined when it's gone.
 */
async function describeNamed(
  event: H3Event,
  table: "body" | "jurisdiction" | undefined,
  id: string,
): Promise<TargetSummary | undefined> {
  if (!table) return;
  const row = await useDb(event)
    .selectFrom(table)
    .select(["id", "name"])
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return undefined;
  return {
    label: row.name,
    path: table === "body" ? bodyPath(row) : jurisdictionPath(row),
    timeZone: null,
    current: {},
  };
}

/**
 * Names the record a proposal is about and gives its page.
 * @param event The current request.
 * @param targetId A meeting, body or place TypeID.
 * @returns Its label and path; undefined when it's gone or empty.
 */
export function describeProposalTarget(
  event: H3Event,
  targetId: string,
): Promise<TargetSummary | undefined> {
  if (parseTypeId(targetId, "meeting")) return describeMeeting(event, targetId);
  if (parseTypeId(targetId, "body")) {
    return describeNamed(event, "body", targetId);
  }
  const isPlace = parseTypeId(targetId, "jurisdiction") !== undefined;
  return describeNamed(event, isPlace ? "jurisdiction" : undefined, targetId);
}
