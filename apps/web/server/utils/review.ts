import type { SessionUser } from "@pma/auth";
import {
  buildDecision,
  buildTrackingDecision,
  contactEmail,
  isTrackingRequest,
  buildMeetingEdit,
  buildSavePressItem,
  listProposals,
  parseTypeId,
  type MeetingChanges,
  type PressInput,
  type ProposalView,
} from "@pma/db";
import {
  cloudflareSender,
  decisionEmail,
  sendAndLog,
  SITE_NAME,
} from "@pma/email";
import type { H3Event } from "h3";
import type { CompiledQuery } from "kysely";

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

/**
 * Emails a contributor that their proposal was decided, if they want that.
 * Never throws.
 * @param event The current request.
 * @param proposal The proposal.
 * @param approved Whether it was approved.
 * @param note The reviewer's note.
 * @returns Nothing.
 */
async function emailDecision(
  event: H3Event,
  proposal: ProposalView,
  approved: boolean,
  note: string | null,
): Promise<void> {
  const env = event.context.cloudflare?.env;
  if (!env?.EMAIL || !env.NOTICES_FROM || proposal.kind === "report") return;
  const db = useDb(event);
  const person = await db
    .selectFrom("auth_user")
    .select(["email", "notify_decisions"])
    .where("id", "=", proposal.proposedBy.id)
    .executeTakeFirst();
  const to = contactEmail(person?.email);
  // Without an address, they see the decision on their account page.
  if (!to || person?.notify_decisions !== 1) return;
  const target = await describeProposalTarget(event, proposal.targetId);
  const origin = siteOrigin(event);
  await sendAndLog(
    db,
    cloudflareSender(env.EMAIL),
    "decision",
    {
      from: { email: env.NOTICES_FROM, name: SITE_NAME },
      to,
      ...decisionEmail({
        approved,
        what: target?.label ?? "a page",
        note,
        pageUrl: `${origin}${target?.path ?? "/"}`,
        accountUrl: `${origin}/account`,
      }),
    },
    new Date().toISOString(),
  );
}

/**
 * Builds the statements that apply an approved proposal: a meeting change as
 * the proposer's, locked against imports; a news article, record link,
 * recording channel or speakers' names added in their name.
 * @param event The current request.
 * @param proposal The proposal.
 * @param actor The admin approving it.
 * @param now The time, ISO 8601.
 * @returns The statements; undefined when the meeting is gone.
 */
async function buildApproval(
  event: H3Event,
  proposal: ProposalView,
  actor: { id: string; role: string },
  now: string,
): Promise<CompiledQuery[] | undefined> {
  const db = useDb(event);
  if (["record", "channel", "place", "speakers"].includes(proposal.kind)) {
    return buildAdditionApproval(event, proposal, actor, now);
  }
  if (proposal.kind === "meeting") {
    return buildMeetingEdit(
      db,
      proposal.targetId,
      proposal.changes as MeetingChanges,
      {
        actor,
        proposal: { id: proposal.id, proposedBy: proposal.proposedBy.id },
        note: proposal.reason,
        evidenceUrl: proposal.evidenceUrl,
        now,
      },
    );
  }
  const press = proposal.changes as unknown as PressInput;
  const plan = await buildSavePressItem(db, press, {
    userId: proposal.proposedBy.id,
    now,
  });
  return plan.statements;
}

/** What a reviewer decided. */
export type Decision = "approve" | "reject" | "close";

const decisionStatus = {
  approve: "approved",
  reject: "rejected",
  close: "closed",
} as const;

/**
 * Applies an admin's decision on a pending proposal or report. Approving a
 * meeting change applies it as the proposer's (locked against imports);
 * approving a news article adds it.
 * @param event The current request.
 * @param reviewer The admin.
 * @param id The proposal.
 * @param decision What they decided.
 * @param note Why; required to reject.
 * @param ids Visible tracking request IDs.
 * @returns Nothing.
 */
export async function decideProposal(
  event: H3Event,
  reviewer: SessionUser,
  id: string,
  decision: Decision,
  note: string,
  ids: string[],
): Promise<void> {
  const db = useDb(event);
  const proposal = await pendingReview(db, id, decision, note);
  const actor = actorOf(reviewer);
  const now = new Date().toISOString();
  const status = decisionStatus[decision];
  if (isTrackingRequest(proposal)) {
    return runBatch(
      event,
      buildTrackingDecision(db, proposal.targetId, {
        ids: [id, ...ids.slice(0, 99)],
        status,
        actor,
        now,
        note: note || null,
      }),
    );
  }
  const close = buildDecision(
    db,
    { id: proposal.id, targetId: proposal.targetId },
    { status, actor, note: note || null, now },
  );
  if (decision !== "approve" || proposal.kind === "report") {
    await runBatch(event, close);
    if (decision !== "close") await emailDecision(event, proposal, false, note);
    return;
  }
  const apply = await buildApproval(event, proposal, actor, now);
  if (!apply) {
    throw createError({
      statusCode: 410,
      statusMessage: "The page it was about is gone",
    });
  }
  await runBatch(event, [...close, ...apply]);
  await emailDecision(event, proposal, true, note || null);
}

/**
 * Validate a decision and reject stale submissions.
 * @param db Current database.
 * @param id Review item.
 * @param decision Requested outcome.
 * @param note Reviewer's explanation.
 * @returns The open proposal.
 */
async function pendingReview(
  db: ReturnType<typeof useDb>,
  id: string,
  decision: Decision,
  note: string,
) {
  const [proposal] = await listProposals(db, { id });
  if (!proposal) {
    throw createError({ statusCode: 404, statusMessage: "No such proposal" });
  }
  if (proposal.status !== "pending") {
    throw createError({
      statusCode: 409,
      statusMessage: "Someone has already decided this one",
    });
  }
  if (decision === "reject" && !note) {
    throw createError({
      statusCode: 422,
      statusMessage: "Say why it's rejected",
    });
  }
  return proposal;
}
