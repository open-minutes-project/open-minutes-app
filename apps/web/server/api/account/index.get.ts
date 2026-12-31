import { can } from "@pma/auth";
import {
  isTrackingRequest,
  listAlertsForEmail,
  listProposals,
  recoveryCodeState,
} from "@pma/db";
import type { H3Event } from "h3";

/**
 * The signed-in person's page: their alerts, their request to contribute,
 * and their proposals.
 * @param event The current request.
 * @returns Their account, or 401 when signed out.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "alerts:manage");
  setResponseHeader(event, "cache-control", "private, no-store");
  const db = useDb(event);
  const page = Math.min(
    10000,
    Math.max(1, Math.trunc(Number(getQuery(event).history)) || 1),
  );
  const [alerts, row, history, recoveryCode] = await Promise.all([
    listAlertsForEmail(db, user.email),
    accountRow(event, user.id),
    listProposals(db, {
      proposedBy: user.id,
      limit: 51,
      offset: (page - 1) * 50,
    }),
    recoveryCodeState(db, user.id),
  ]);
  const proposals = history.slice(0, 50);
  const targets = await proposalTargets(event, proposals);
  return {
    ...describeViewer(await getSignIn(event)),
    recoveryCode,
    canRemoveEmail: accountSignUpsOpen(event),
    page,
    hasOlder: history.length > 50,
    alerts: alerts.map((a) => Object.assign(a, { bodyPath: bodyPath(a.body) })),
    contributorRequestedAt: row.contributor_requested_at,
    notifyDecisions: row.notify_decisions === 1,
    canPropose: can(user, "propose"),
    proposals: proposals.map((p) => ({
      id: p.id,
      kind: p.kind,
      request: isTrackingRequest(p)
        ? [p.changes.body, p.changes.name, p.changes.state].join(", ")
        : null,
      status: p.status,
      createdAt: p.createdAt,
      reviewNote: p.reviewNote,
      target: targets.get(p.targetId)
        ? {
            label: targets.get(p.targetId)!.label,
            path: targets.get(p.targetId)!.path,
          }
        : null,
    })),
  };
});

/**
 * Reads what the session doesn't hold about an account.
 * @param event Account request.
 * @param id The account.
 * @returns When they asked to contribute, and whether to email decisions.
 */
async function accountRow(event: H3Event, id: string) {
  return await useDb(event)
    .selectFrom("auth_user")
    .select(["contributor_requested_at", "notify_decisions"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
}

/**
 * Fetch the display names of linked records once each.
 * @param event Account request.
 * @param proposals The current page of suggestions.
 * @returns A map by target ID.
 */
async function proposalTargets(
  event: H3Event,
  proposals: { targetId: string }[],
) {
  const ids = [...new Set(proposals.map((p) => p.targetId))];
  return new Map(
    await Promise.all(
      ids.map(
        async (id) => [id, await describeProposalTarget(event, id)] as const,
      ),
    ),
  );
}
