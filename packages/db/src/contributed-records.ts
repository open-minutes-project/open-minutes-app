/**
 * Records people add by hand (ADR 0012): a missing agenda, packet, minutes or
 * recording link on a meeting, and a channel where a body posts recordings.
 * Each is recorded in the audit trail. Video is linked, never stored.
 */
import { sql, type CompiledQuery } from "kysely";

import { buildAuditEvent, type Actor } from "./audit.ts";
import type { Db } from "./index.ts";
import type { ArtifactType } from "./schema-meetings.ts";
import { newTypeId } from "./typeid.ts";

/** Record types a person may add a link for. */
export const LINKABLE_RECORD_TYPES = [
  "agenda",
  "packet",
  "minutes",
  "video",
  "audio",
] as const satisfies readonly ArtifactType[];

export type LinkableRecordType = (typeof LINKABLE_RECORD_TYPES)[number];

/** Who added something, and why. */
export interface AddContext {
  actor: Actor;
  proposalId?: string | null;
  note?: string | null;
  now: string;
}

/**
 * Builds the statements that add a record link to a meeting: an artifact with
 * no owning source and one version that holds only the link. The import or
 * link checks can fill in the rest later.
 * @param db The database.
 * @param record The meeting, the record's type and its address.
 * @param record.meetingId The meeting.
 * @param record.type What the record is.
 * @param record.url Where it is.
 * @param context Who, why and when.
 * @returns The statements.
 */
export function buildAddRecordLink(
  db: Db,
  record: { meetingId: string; type: LinkableRecordType; url: string },
  context: AddContext,
): CompiledQuery[] {
  const artifactId = newTypeId("artifact");
  return [
    db
      .insertInto("artifact")
      .values({
        id: artifactId,
        meeting_id: record.meetingId,
        type: record.type,
        sequence: sql<number>`(SELECT coalesce(max(sequence), 0) + 1 FROM artifact WHERE meeting_id = ${record.meetingId} AND type = ${record.type})`,
        source_id: null,
      })
      .compile(),
    db
      .insertInto("artifact_version")
      .values({
        id: newTypeId("artifact_version"),
        artifact_id: artifactId,
        source_url: record.url,
        retrieved_at: context.now,
        stage: record.type === "minutes" ? "approved" : null,
      })
      .compile(),
    buildAuditEvent(db, {
      actor: context.actor,
      action: "record.add",
      targetId: record.meetingId,
      after: { type: record.type, url: record.url, artifactId },
      proposalId: context.proposalId ?? null,
      note: context.note ?? null,
      evidenceUrl: record.url,
      now: context.now,
    }),
  ];
}

/**
 * Builds the statements that add a YouTube channel where a body posts its
 * recordings, checked after each import round.
 * @param db The database.
 * @param channel The body, the channel's ID and text every title has.
 * @param channel.bodyId The body.
 * @param channel.channelId The channel's ID, starting `UC`, or a
 * playlist's, starting `PL`.
 * @param channel.titleIncludes Text every recording's title has.
 * @param context Who, why and when.
 * @returns The statements.
 */
export function buildAddChannel(
  db: Db,
  channel: { bodyId: string; channelId: string; titleIncludes: string },
  context: AddContext,
): CompiledQuery[] {
  return [
    db
      .insertInto("recording_channel")
      .values({
        id: newTypeId("recording_channel"),
        body_id: channel.bodyId,
        platform: "youtube",
        channel_id: channel.channelId,
        title_includes: channel.titleIncludes,
      })
      .onConflict((oc) => oc.doNothing())
      .compile(),
    buildAuditEvent(db, {
      actor: context.actor,
      action: "channel.add",
      targetId: channel.bodyId,
      after: channel,
      proposalId: context.proposalId ?? null,
      note: context.note ?? null,
      now: context.now,
    }),
  ];
}

/**
 * Reads a YouTube channel or playlist ID from what a person pasted: the ID
 * itself, a `youtube.com/channel/UC…` address or a `youtube.com/playlist?list=PL…`
 * one. Handles (`@name`) need a lookup, so they aren't accepted. A video's
 * address isn't either, even when it names the playlist it was opened from.
 * @param text What was pasted.
 * @returns The ID, or undefined.
 */
export function parseChannelId(text: string): string | undefined {
  const pasted = text.trim();
  const match =
    /(?:^|\/channel\/)(UC[\w-]{22})(?:[/?#]|$)/u.exec(pasted) ??
    /(?:^|\/playlist\?(?:[^#]*&)?list=)(PL[\w-]{10,64})(?:[&#]|$)/u.exec(
      pasted,
    );
  return match?.[1];
}
