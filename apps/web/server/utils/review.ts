import type { SessionUser } from "@pma/auth";
import {
  buildDecision,
  buildRemoveWording,
  buildTrackingDecision,
  contactEmail,
  isTrackingRequest,
  buildMeetingEdit,
  buildSavePressItem,
  listProposals,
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

import type { ReviewDecision } from "./link-reports.ts";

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
  // Readers are told on their account page, and promised no email (ADR 0028).
  if (proposal.from === "reader") return;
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
 * Emails everyone whose suggestions were decided together.
 * @param event The current request.
 * @param proposals What they sent.
 * @param decision What was decided.
 * @param decision.status The outcome.
 * @param decision.note The reviewer's note.
 * @returns Nothing.
 */
async function emailDecisions(
  event: H3Event,
  proposals: ProposalView[],
  decision: { status: string; note: string | null },
): Promise<void> {
  const approved = decision.status === "approved";
  for (const proposal of proposals) {
    // oxlint-disable-next-line no-await-in-loop -- one email at a time
    await emailDecision(event, proposal, approved, decision.note);
  }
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
export type Decision =
  | "approve"
  | "reject"
  /** Reject it and take out its wording, which names a private person. */
  | "remove"
  | "close";

const decisionStatus = {
  approve: "approved",
  reject: "rejected",
  remove: "rejected",
  close: "closed",
} as const;

/** What the sender is told when the wording is removed without a note. */
const REMOVED_NOTE = "It may name a member of the public, so we removed it.";

/**
 * Applies an admin's decision on a pending proposal or report. Approving a
 * meeting change applies it as the proposer's (locked against imports);
 * approving a news article adds it.
 * @param event The current request.
 * @param reviewer The admin.
 * @param id The proposal.
 * @param decision What they decided.
 * @param note Why; required to reject.
 * @param options The rest of what the reviewer saw or chose.
 * @param options.ids The other tracking requests or link reports shown with it.
 * @param options.url The right address, for reports of a wrong link.
 * @returns Nothing.
 */
export async function decideProposal(
  event: H3Event,
  reviewer: SessionUser,
  id: string,
  decision: Decision,
  note: string,
  options: { ids: string[]; url: string },
): Promise<void> {
  const db = useDb(event);
  const proposal = await pendingReview(db, id, decision, note);
  const removeWording = decision === "remove";
  const how = {
    status: decisionStatus[decision],
    removeWording,
    note: note || (removeWording ? REMOVED_NOTE : null),
    url: options.url,
    actor: actorOf(reviewer),
    now: new Date().toISOString(),
  };
  if (isTrackingRequest(proposal)) {
    const ids = [id, ...options.ids.slice(0, 99)];
    await runBatch(event, [
      ...buildTrackingDecision(db, proposal.targetId, {
        ...how,
        ids,
      }),
      ...(removeWording ? ids.map((each) => buildRemoveWording(db, each)) : []),
    ]);
    return;
  }
  const decided =
    proposal.kind === "link"
      ? await decideLinkReports(event, proposal, options.ids, how)
      : await decideOne(event, proposal, how);
  if (decision !== "close") await emailDecisions(event, decided, how);
}

/**
 * Applies a decision on one proposal that stands alone.
 * @param event The current request.
 * @param proposal The proposal.
 * @param decision What was decided.
 * @returns The proposal, in a list.
 */
async function decideOne(
  event: H3Event,
  proposal: ProposalView,
  decision: ReviewDecision,
): Promise<ProposalView[]> {
  const db = useDb(event);
  const { status, actor, note, now } = decision;
  const statements = buildDecision(db, proposal, { status, actor, note, now });
  if (decision.removeWording) {
    statements.push(buildRemoveWording(db, proposal.id));
  }
  if (status === "approved" && proposal.kind !== "report") {
    const apply = await buildApproval(event, proposal, actor, now);
    if (!apply) {
      throw createError({
        statusCode: 410,
        statusMessage: "The page it was about is gone",
      });
    }
    statements.push(...apply);
  }
  await runBatch(event, statements);
  return [proposal];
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
