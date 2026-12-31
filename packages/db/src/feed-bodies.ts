/** Who held the meetings a feed lists. */
import type { Db } from "./index.ts";
import { selectInChunks } from "./limits.ts";

/** A body and the place it belongs to, by name. */
export interface FeedBody {
  name: string;
  place: string;
}

/**
 * The bodies each meeting convened, convening body first.
 * @param db The database.
 * @param meetingIds Meeting TypeIDs.
 * @returns Bodies by meeting ID.
 */
export async function loadFeedBodies(
  db: Db,
  meetingIds: string[],
): Promise<Map<string, FeedBody[]>> {
  const bodies = new Map<string, FeedBody[]>();
  if (meetingIds.length === 0) return bodies;
  const rows = await selectInChunks(
    meetingIds,
    async (ids) =>
      await db
        .selectFrom("meeting_body as mb")
        .innerJoin("body as b", "b.id", "mb.body_id")
        .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
        .select(["mb.meeting_id as meetingId", "b.name", "j.name as place"])
        .where("mb.meeting_id", "in", ids)
        .orderBy("mb.meeting_id")
        .orderBy("mb.position")
        .execute(),
  );
  for (const { meetingId, ...body } of rows) {
    bodies.set(meetingId, [...(bodies.get(meetingId) ?? []), body]);
  }
  return bodies;
}
