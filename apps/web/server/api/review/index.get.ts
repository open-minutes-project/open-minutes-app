import { listProposals, type ProposalStatus } from "@pma/db";

/**
 * The review queue for admins: pending proposals and reports, oldest first,
 * with each page's current values to compare.
 * @param event The current request; `status` in the query (default pending).
 * @returns The proposals.
 */
export default defineEventHandler(async (event) => {
  await requireCan(event, "review");
  const status = String(getQuery(event).status ?? "pending") as ProposalStatus;
  const proposals = await listProposals(useDb(event), { status, limit: 100 });
  return Promise.all(
    proposals.map(async (p) =>
      Object.assign(p, {
        target: (await describeProposalTarget(event, p.targetId)) ?? null,
      }),
    ),
  );
});
