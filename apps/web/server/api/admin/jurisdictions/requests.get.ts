import { listProposals } from "@pma/db";

/**
 * Show requests as setup context. No plugin or body is selected from them.
 * @param event The selected government.
 * @returns Pending and approved suggestions, without requester identities.
 */
export default defineEventHandler(async (event) => {
  await requireCan(event, "review");
  setResponseHeader(event, "cache-control", "private, no-store");
  const census = String(getQuery(event).census ?? "");
  if (!/^\d{6}$/u.test(census)) return [];
  const proposals = await listProposals(useDb(event), {
    kind: "place",
    forSetup: true,
    targetId: `census_${census}`,
  });
  return proposals.map((p) => ({
    id: p.id,
    body: String(p.changes.body),
    note: p.reason,
    website: p.evidenceUrl,
  }));
});
