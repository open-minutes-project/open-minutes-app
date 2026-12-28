import { can, type SessionUser } from "@pma/auth";
import {
  buildMeetingEdit,
  countProposals,
  createProposal,
  submitReport,
  changedMeetingFields,
  meetingFieldValues,
  type MeetingChanges,
  type PressInput,
  type ProposalKind,
} from "@pma/db";
import type { H3Event } from "h3";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Kinds that share the suggestion limits; reports have their own. */
const SUGGESTION_KINDS: ProposalKind[] = [
  "meeting",
  "press",
  "record",
  "channel",
  "place",
  "speakers",
];

/** Limits per person (ADR 0012). Admins' own edits aren't limited. */
export const LIMITS = {
  proposalsPerDay: 50,
  pendingProposals: 25,
  reportsPerDay: 10,
} as const;

/**
 * Stops the request when a person has proposed too much.
 * @param event The current request.
 * @param user Who.
 * @param kind What they're proposing.
 * @returns Nothing; throws 429 past a limit.
 */
export async function checkLimits(
  event: H3Event,
  user: SessionUser,
  kind: ProposalKind,
): Promise<void> {
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const kinds: ProposalKind[] =
    kind === "report" ? ["report"] : SUGGESTION_KINDS;
  const counts = await countProposals(useDb(event), user.id, since, kinds);
  const perDay =
    kind === "report" ? LIMITS.reportsPerDay : LIMITS.proposalsPerDay;
  if (
    counts.recent >= perDay ||
    (kind !== "report" && counts.pending >= LIMITS.pendingProposals)
  ) {
    throw createError({
      statusCode: 429,
      statusMessage: "You've reached today's limit. Try again tomorrow.",
    });
  }
}

/**
 * Changes a meeting at once (admins) or saves a proposal (contributors).
 * @param event The current request.
 * @param user The signed-in person, already allowed to propose.
 * @param meetingId The meeting.
 * @param input What to change, why, and where it can be seen.
 * @param input.changes The new values.
 * @param input.reason Why.
 * @param input.evidenceUrl Where the right value can be seen.
 * @returns `edited`, `proposed`, or `unchanged` when nothing differs.
 */
export async function changeMeeting(
  event: H3Event,
  user: SessionUser,
  meetingId: string,
  input: {
    changes: MeetingChanges;
    reason: string;
    evidenceUrl: string | null;
  },
): Promise<"edited" | "proposed" | "unchanged"> {
  const db = useDb(event);
  const current = await meetingFieldValues(db, meetingId);
  if (!current) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  const changes = Object.fromEntries(
    changedMeetingFields(current, input.changes).map((f) => [
      f,
      input.changes[f] ?? null,
    ]),
  ) as MeetingChanges;
  if (Object.keys(changes).length === 0) return "unchanged";
  const now = new Date().toISOString();
  if (can(user, "edit")) {
    const statements = await buildMeetingEdit(db, meetingId, changes, {
      actor: actorOf(user),
      note: input.reason || null,
      evidenceUrl: input.evidenceUrl,
      now,
    });
    await runBatch(event, statements ?? []);
    return "edited";
  }
  await checkLimits(event, user, "meeting");
  await createProposal(db, {
    kind: "meeting",
    targetId: meetingId,
    changes,
    base: Object.fromEntries(
      Object.keys(changes).map((f) => [f, current[f as keyof typeof current]]),
    ),
    reason: input.reason,
    evidenceUrl: input.evidenceUrl,
    proposedBy: user.id,
    now,
  });
  return "proposed";
}

/**
 * Saves a contributor's suggested news article as a proposal.
 * @param event The current request.
 * @param user The contributor.
 * @param input The article, already checked, linked to one record.
 * @returns Nothing.
 */
export async function proposePress(
  event: H3Event,
  user: SessionUser,
  input: PressInput,
): Promise<void> {
  await checkLimits(event, user, "press");
  const db = useDb(event);
  const duplicate = await db
    .selectFrom("press_item")
    .select("id")
    .where("url", "=", input.url)
    .executeTakeFirst();
  if (duplicate) {
    throw createError({
      statusCode: 409,
      statusMessage: "That article has already been added",
    });
  }
  await createProposal(db, {
    kind: "press",
    targetId: input.targets[0] ?? "",
    changes: { ...input },
    base: {},
    reason: "Suggested news article",
    evidenceUrl: input.url,
    proposedBy: user.id,
    now: new Date().toISOString(),
  });
}

/**
 * Saves a report of a problem on a page.
 * @param event The current request.
 * @param user The reader.
 * @param targetId The meeting or body.
 * @param note What's wrong, in their words.
 * @returns Nothing.
 */
export async function reportProblem(
  event: H3Event,
  user: SessionUser,
  targetId: string,
  note: string,
): Promise<void> {
  const saved = await submitReport(useDb(event), {
    userId: user.id,
    targetId,
    note,
    now: new Date().toISOString(),
    dailyLimit: LIMITS.reportsPerDay,
  });
  if (!saved)
    throw createError({
      statusCode: 429,
      statusMessage: "You've reached today's limit. Try again tomorrow.",
    });
}
