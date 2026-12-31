import {
  directoryEntry,
  isTrackingRequest,
  listProposals,
  type ProposalStatus,
  type ProposerRole,
} from "@pma/db";

const senders: ProposerRole[] = ["reader", "contributor"];

/**
 * The review queue for admins: pending proposals and reports, oldest first,
 * with each page's current values to compare.
 * @param event The current request; `status` in the query (default pending),
 *   and `from` for only what readers or contributors sent.
 * @returns The proposals.
 */
export default defineEventHandler(async (event) => {
  await requireCan(event, "review");
  setResponseHeader(event, "cache-control", "private, no-store");
  const status = String(getQuery(event).status ?? "pending") as ProposalStatus;
  const from = senders.find((role) => role === getQuery(event).from);
  const proposals = await listProposals(useDb(event), {
    status,
    from,
    limit: 100,
  });
  // Requests for one place, and reports of one link, are decided once.
  const groups = Map.groupBy(proposals, (p) => {
    if (isTrackingRequest(p)) return p.targetId;
    return p.kind === "link" && status === "pending" ? reportedRecord(p) : p.id;
  });
  return Promise.all(
    [...groups.values()].map(async (group) => {
      const p = group[0]!;
      const requests = p.changes.censusId
        ? group.map((r) => ({
            id: r.id,
            requester: r.proposedBy.email ?? r.proposedBy.name,
            body: String(r.changes.body),
            note: r.reason,
            website: r.evidenceUrl,
          }))
        : [];
      const listing = isTrackingRequest(p)
        ? await directoryEntry(useDb(event), p.targetId.slice(7))
        : undefined;
      return Object.assign(p, {
        existingPlace: listing?.jurisdictionId ?? null,
        canSetUp: Boolean(listing?.active),
        requests,
        link:
          p.kind === "link" ? await describeLinkReports(event, group) : null,
        target: (await describeProposalTarget(event, p.targetId)) ?? null,
      });
    }),
  );
});
