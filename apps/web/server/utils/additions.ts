import { can, type SessionUser } from "@pma/auth";
import {
  buildAddChannel,
  buildAddRecordLink,
  createProposal,
  type LinkableRecordType,
  type ProposalView,
} from "@pma/db";
import type { H3Event } from "h3";
import type { CompiledQuery } from "kysely";

/** A missing record's link, as posted from `/records/suggest`. */
export interface RecordInput {
  meetingId: string;
  type: LinkableRecordType;
  url: string;
  reason: string;
}

/** A body's recording channel, as posted from `/recordings/suggest`. */
export interface ChannelInput {
  bodyId: string;
  channelId: string;
  titleIncludes: string;
  reason: string;
}

/** A public body or place to add, as posted from `/places/suggest`. */
export interface PlaceInput {
  /** The place it's in, or empty for a new place. */
  placeId: string;
  name: string;
  website: string;
  reason: string;
}

/**
 * Adds a record link at once (admins) or saves it as a proposal.
 * @param event The current request.
 * @param user The signed-in person, already allowed to propose.
 * @param input The meeting, type, link and why.
 * @returns `edited` or `proposed`.
 */
export async function addRecord(
  event: H3Event,
  user: SessionUser,
  input: RecordInput,
): Promise<"edited" | "proposed"> {
  const now = new Date().toISOString();
  const { meetingId, type, url, reason } = input;
  if (can(user, "edit")) {
    await runBatch(
      event,
      buildAddRecordLink(
        useDb(event),
        { meetingId, type, url },
        { actor: actorOf(user), note: reason || null, now },
      ),
    );
    return "edited";
  }
  await checkLimits(event, user, "record");
  await createProposal(useDb(event), {
    kind: "record",
    targetId: meetingId,
    changes: { type, url },
    base: {},
    reason,
    evidenceUrl: url.startsWith("https://") ? url : null,
    proposedBy: user.id,
    now,
  });
  return "proposed";
}

/**
 * Adds a recording channel at once (admins) or saves it as a proposal.
 * @param event The current request.
 * @param user The signed-in person, already allowed to propose.
 * @param input The body, channel and why.
 * @returns `edited` or `proposed`.
 */
export async function addChannel(
  event: H3Event,
  user: SessionUser,
  input: ChannelInput,
): Promise<"edited" | "proposed"> {
  const now = new Date().toISOString();
  const { bodyId, channelId, titleIncludes, reason } = input;
  if (can(user, "edit")) {
    await runBatch(
      event,
      buildAddChannel(
        useDb(event),
        { bodyId, channelId, titleIncludes },
        { actor: actorOf(user), note: reason || null, now },
      ),
    );
    return "edited";
  }
  await checkLimits(event, user, "channel");
  await createProposal(useDb(event), {
    kind: "channel",
    targetId: bodyId,
    changes: { channelId, titleIncludes },
    base: {},
    reason,
    evidenceUrl: `https://www.youtube.com/channel/${channelId}`,
    proposedBy: user.id,
    now,
  });
  return "proposed";
}

/**
 * Saves a suggested public body or place. Setting one up takes an admin at
 * `/admin/jurisdictions/new`, so even admins' suggestions wait in review.
 * @param event The current request.
 * @param user The signed-in person, already allowed to propose.
 * @param input The name, website and why.
 * @returns Nothing.
 */
export async function proposePlace(
  event: H3Event,
  user: SessionUser,
  input: PlaceInput,
): Promise<void> {
  await checkLimits(event, user, "place");
  await createProposal(useDb(event), {
    kind: "place",
    targetId: input.placeId,
    changes: { name: input.name, website: input.website },
    base: {},
    reason: input.reason,
    evidenceUrl: input.website.startsWith("https://") ? input.website : null,
    proposedBy: user.id,
    now: new Date().toISOString(),
  });
}

/**
 * Builds the statements that apply an approved record, channel or speakers
 * suggestion in the proposer's name. An approved place adds nothing by itself: the
 * admin sets it up from `/admin/jurisdictions/new`.
 * @param event The current request.
 * @param proposal The proposal.
 * @param actor The admin approving it.
 * @param now The time, ISO 8601.
 * @returns The statements.
 */
export async function buildAdditionApproval(
  event: H3Event,
  proposal: ProposalView,
  actor: { id: string; role: string },
  now: string,
): Promise<CompiledQuery[]> {
  const db = useDb(event);
  const context = {
    actor,
    proposalId: proposal.id,
    note: proposal.reason,
    now,
  };
  const c = proposal.changes;
  if (proposal.kind === "speakers") {
    return await buildSpeakersApproval(event, c, {
      actor,
      proposal: { id: proposal.id, proposedBy: proposal.proposedBy.id },
      note: proposal.reason,
      now,
    });
  }
  if (proposal.kind === "record") {
    return buildAddRecordLink(
      db,
      {
        meetingId: proposal.targetId,
        type: c.type as LinkableRecordType,
        url: String(c.url),
      },
      context,
    );
  }
  if (proposal.kind === "channel") {
    return buildAddChannel(
      db,
      {
        bodyId: proposal.targetId,
        channelId: String(c.channelId),
        titleIncludes: String(c.titleIncludes ?? ""),
      },
      context,
    );
  }
  return [];
}
