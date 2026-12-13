/**
 * Finds the stored meeting a plugin's record is: by its identifiers, or else
 * by convening body and start when another source stored the same session.
 */
import type { Meeting } from "@pma/source-sdk";

import { findByIdentifiers, ImportError, type PlanContext } from "./plan.ts";

/**
 * The ways one UTC instant may be written, with and without milliseconds.
 * @param start A UTC ISO 8601 instant.
 * @returns Its distinct spellings.
 */
function instantSpellings(start: string): string[] {
  const withMs = new Date(start).toISOString();
  return [...new Set([start, withMs, withMs.replace(".000Z", "Z")])];
}

/**
 * Finds a meeting another source (or the seed data) already stored for the
 * same body at the same start: the same session found two ways. Only a
 * single, unambiguous match counts.
 * @param ctx The plan context.
 * @param bodyId The convening body.
 * @param start The meeting's start, UTC.
 * @returns The meeting's ID, if exactly one matches.
 */
async function findSameSession(
  ctx: PlanContext,
  bodyId: string,
  start: string,
): Promise<string | undefined> {
  const rows = await ctx.db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .select("m.id")
    .where("mb.body_id", "=", bodyId)
    .where("mb.position", "=", 0)
    .where("m.start_at", "in", instantSpellings(start))
    .where((eb) =>
      eb.or([
        eb("m.source_id", "is", null),
        eb("m.source_id", "!=", ctx.source.id),
      ]),
    )
    .limit(2)
    .execute();
  return rows.length === 1 ? rows[0]?.id : undefined;
}

/**
 * Finds the meeting a plugin's record matches: by its identifiers, or else
 * by convening body and start when another source stored it.
 * @param ctx The plan context.
 * @param meeting The plugin's meeting.
 * @param bodyId Its convening body.
 * @returns The stored meeting, if any.
 */
export async function findMeeting(
  ctx: PlanContext,
  meeting: Meeting,
  bodyId: string,
) {
  const matches = await findByIdentifiers(
    ctx.db,
    meeting.identifiers,
    "meeting_",
  );
  if (matches.length > 1) {
    throw new ImportError(
      `identifiers match ${matches.length} different meetings: ${matches.join(", ")}`,
    );
  }
  const id = matches[0] ?? (await findSameSession(ctx, bodyId, meeting.start));
  if (id === undefined) return;
  return await ctx.db
    .selectFrom("meeting")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
}
