import { can, type RoleHolder, type SessionUser } from "@pma/auth";
import {
  buildMeetingEdit,
  createProposalWithin,
  submitReport,
  changedMeetingFields,
  meetingFieldValues,
  type MeetingChanges,
  type PressInput,
  type ProposalInput,
  type ProposalKind,
} from "@pma/db";
import type { H3Event } from "h3";

/** Kinds that share the suggestion limits; reports have their own. */
const SUGGESTION_KINDS: ProposalKind[] = [
  "meeting",
  "press",
  "record",
  "channel",
  "place",
  "speakers",
  "link",
];

/** Problem reports and tracking requests each person may send a day. */
export const REPORTS_PER_DAY = 10;

/**
 * How many suggestions someone may send (ADR 0012, 0028). Readers may send
 * fewer, since anyone can make an account. Admins' own edits aren't limited.
 * @param user Who.
 * @returns The most in a day, and the most waiting for review at once.
 */
export function suggestionLimits(user: RoleHolder): {
  perDay: number;
  waiting: number;
} {
  return can(user, "propose")
    ? { perDay: 50, waiting: 25 }
    : { perDay: 10, waiting: 10 };
}

/**
 * Saves a suggestion if the person is within their limits.
 * @param event The current request.
 * @param user Who.
 * @param input What they suggest, about which record, and why.
 * @returns Whether it was saved.
 */
export async function trySuggestion(
  event: H3Event,
  user: SessionUser,
  input: Omit<ProposalInput, "proposedBy">,
): Promise<boolean> {
  return await createProposalWithin(
    useDb(event),
    { ...input, proposedBy: user.id },
    { ...suggestionLimits(user), kinds: SUGGESTION_KINDS },
  );
}

/**
 * Saves a suggestion, or stops the request past a limit.
 * @param event The current request.
 * @param user Who.
 * @param input What they suggest, about which record, and why.
 * @returns Nothing; throws 429 past a limit.
 */
export async function saveSuggestion(
  event: H3Event,
  user: SessionUser,
  input: Omit<ProposalInput, "proposedBy">,
): Promise<void> {
  if (await trySuggestion(event, user, input)) return;
  throw createError({
    statusCode: 429,
    statusMessage: "You've reached the limit. Try again tomorrow.",
  });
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
  await saveSuggestion(event, user, {
    kind: "meeting",
    targetId: meetingId,
    changes,
    base: Object.fromEntries(
      Object.keys(changes).map((f) => [f, current[f as keyof typeof current]]),
    ),
    reason: input.reason,
    evidenceUrl: input.evidenceUrl,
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
  await saveSuggestion(event, user, {
    kind: "press",
    targetId: input.targets[0] ?? "",
    changes: { ...input },
    base: {},
    reason: "Suggested news article",
    evidenceUrl: input.url,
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
    dailyLimit: REPORTS_PER_DAY,
  });
  if (!saved)
    throw createError({
      statusCode: 429,
      statusMessage: "You've reached today's limit. Try again tomorrow.",
    });
}
