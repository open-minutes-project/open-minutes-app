/** An account's favorite bodies, each with its next and latest meetings. */
import { sql } from "kysely";

import { activeBodyCountInPlace, isSoleActiveBody } from "./body-sole.ts";
import type { Db } from "./index.ts";
import type { VersionLink } from "./meeting-detail.ts";
import {
  selectMeetingSummaries,
  toMeetingSummary,
  type MeetingSummary,
} from "./meetings.ts";
import type { ArtifactType, LinkStatus, MinutesStage } from "./schema.ts";

/** The current version of one of a meeting's records. */
export interface FavoriteRecord {
  type: ArtifactType;
  sourceUrl: string;
  mediaType: string | null;
  stage: MinutesStage | null;
  link: Pick<VersionLink, "status" | "archiveUrl"> | null;
}

export interface FavoriteBody {
  id: string;
  name: string;
  dissolutionDate: string | null;
  isSoleBody: boolean;
  jurisdiction: { id: string; name: string };
  /** The next one going ahead, or the soonest called off if none is. */
  next: MeetingSummary | null;
  /** The latest past one, passing over those called off. */
  latest: (MeetingSummary & { records: FavoriteRecord[] }) | null;
}

/**
 * IDs to match, bound once, since D1 allows only 100 parameters per query.
 * @param ids The IDs.
 * @returns A subquery to use with `in`.
 */
const idList = (ids: string[]) =>
  sql<string>`(SELECT value FROM json_each(${JSON.stringify(ids)}))`;

/**
 * An account's favorites, naming the two meetings to show for each.
 * @param db The database.
 * @param userId The account.
 * @param now The current time, UTC ISO 8601.
 * @returns The bodies by name, then place.
 */
async function favoriteRows(db: Db, userId: string, now: string) {
  const held = sql`FROM meeting_body mb JOIN meeting m ON m.id = mb.meeting_id
    WHERE mb.body_id = b.id`;
  return await db
    .selectFrom("favorite_body as f")
    .innerJoin("body as b", "b.id", "f.body_id")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select([
      "b.id",
      "b.name",
      "b.dissolution_date as dissolutionDate",
      "j.id as placeId",
      "j.name as place",
      activeBodyCountInPlace().as("activeBodyCount"),
      sql<string | null>`(SELECT m.id ${held} AND m.start_at >= ${now}
        ORDER BY m.status IN ('cancelled', 'rescheduled'), m.start_at, m.id
        LIMIT 1)`.as("nextId"),
      sql<string | null>`(SELECT m.id ${held} AND m.start_at < ${now}
        AND m.status IN ('scheduled', 'held')
        ORDER BY m.start_at DESC, m.id LIMIT 1)`.as("latestId"),
    ])
    .where("f.user_id", "=", userId)
    .orderBy(sql`b.name COLLATE NOCASE`)
    .orderBy("j.name")
    .orderBy("b.id")
    .execute();
}

/**
 * The current version of each kind of record some meetings have, leaving out
 * attachments and what belongs to one agenda item.
 * @param db The database.
 * @param meetingIds The meetings.
 * @returns The records by meeting.
 */
async function currentRecords(
  db: Db,
  meetingIds: string[],
): Promise<Map<string, FavoriteRecord[]>> {
  const rows = await db
    .selectFrom("artifact as a")
    .innerJoin("artifact_version as v", (join) =>
      join.on(
        "v.id",
        "=",
        sql<string>`(SELECT id FROM artifact_version WHERE artifact_id = a.id
          ORDER BY retrieved_at DESC, created_at DESC, id DESC LIMIT 1)`,
      ),
    )
    .leftJoin("link_check as c", "c.url", "v.source_url")
    .select([
      "a.meeting_id as meetingId",
      "a.type",
      "v.source_url as sourceUrl",
      "v.media_type as mediaType",
      "v.stage",
      "c.status as linkStatus",
      "c.archive_url as archiveUrl",
    ])
    .where("a.meeting_id", "in", idList(meetingIds))
    .where("a.agenda_item_id", "is", null)
    .where("a.type", "not in", ["attachment", "transcript"])
    .orderBy("a.type")
    .orderBy("a.sequence")
    .execute();
  const found = new Map<string, FavoriteRecord[]>();
  for (const { meetingId, linkStatus, archiveUrl, ...record } of rows) {
    const records = found.get(meetingId) ?? [];
    if (records.some((r) => r.type === record.type)) continue;
    records.push(
      Object.assign(record, { link: toLink(linkStatus, archiveUrl) }),
    );
    found.set(meetingId, records);
  }
  return found;
}

/**
 * What a link check found, if there was one.
 * @param status Its result.
 * @param archiveUrl The Internet Archive's copy, if any.
 * @returns The two together, or `null` for an unchecked link.
 */
function toLink(
  status: LinkStatus | null,
  archiveUrl: string | null,
): FavoriteRecord["link"] {
  return status ? { status, archiveUrl } : null;
}

/**
 * When a body next meets, for sorting.
 * @param body The body.
 * @param body.next Its next meeting.
 * @returns The start of a meeting that's going ahead; otherwise a value
 *   after every date.
 */
function nextStart({ next }: FavoriteBody): string {
  const goingAhead = next?.status === "scheduled" || next?.status === "held";
  return goingAhead ? next.startAt : "~";
}

/**
 * An account's favorite bodies. Only for the account's owner.
 * @param db The database.
 * @param userId The account.
 * @param now The current time, UTC ISO 8601.
 * @returns Those meeting soonest first, then the rest by name.
 */
export async function listFavorites(
  db: Db,
  userId: string,
  now = new Date().toISOString(),
): Promise<FavoriteBody[]> {
  const rows = await favoriteRows(db, userId, now);
  const latestIds = rows.flatMap((r) => r.latestId ?? []);
  const ids = [...rows.flatMap((r) => r.nextId ?? []), ...latestIds];
  if (rows.length === 0) return [];
  const [summaries, records] = await Promise.all([
    selectMeetingSummaries(db, now).where("m.id", "in", idList(ids)).execute(),
    currentRecords(db, latestIds),
  ]);
  const meetings = new Map(
    summaries.map((row) => [row.id, toMeetingSummary(row)]),
  );
  const bodies = rows.map((row): FavoriteBody => {
    const latest = meetings.get(row.latestId ?? "");
    return {
      id: row.id,
      name: row.name,
      dissolutionDate: row.dissolutionDate,
      isSoleBody: isSoleActiveBody(row.dissolutionDate, row.activeBodyCount),
      jurisdiction: { id: row.placeId, name: row.place },
      next: meetings.get(row.nextId ?? "") ?? null,
      latest: latest
        ? Object.assign({}, latest, { records: records.get(latest.id) ?? [] })
        : null,
    };
  });
  // Sorting is stable, so bodies without a next meeting stay in name order.
  return bodies.toSorted((a, b) =>
    nextStart(a) < nextStart(b) ? -1 : Number(nextStart(a) > nextStart(b)),
  );
}
