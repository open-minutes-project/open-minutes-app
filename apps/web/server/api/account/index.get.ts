import { can } from "@pma/auth";
import { listAlertsForEmail, listProposals } from "@pma/db";

/**
 * The signed-in person's page: their alerts, their request to contribute,
 * and their proposals.
 * @param event The current request.
 * @returns Their account, or 401 when signed out.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "alerts:manage");
  const db = useDb(event);
  const [alerts, row, proposals] = await Promise.all([
    listAlertsForEmail(db, user.email),
    db
      .selectFrom("auth_user")
      .select(["contributor_requested_at", "notify_decisions"])
      .where("id", "=", user.id)
      .executeTakeFirstOrThrow(),
    listProposals(db, { proposedBy: user.id, limit: 50 }),
  ]);
  const targets = new Map(
    await Promise.all(
      [...new Set(proposals.map((p) => p.targetId))].map(
        async (id) => [id, await describeProposalTarget(event, id)] as const,
      ),
    ),
  );
  return {
    ...describeViewer(user),
    alerts: alerts.map((a) => ({
      ...a,
      bodyPath: bodyPath(a.body),
    })),
    contributorRequestedAt: row.contributor_requested_at,
    notifyDecisions: row.notify_decisions === 1,
    canPropose: can(user, "propose"),
    proposals: proposals.map((p) => ({
      id: p.id,
      kind: p.kind,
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
