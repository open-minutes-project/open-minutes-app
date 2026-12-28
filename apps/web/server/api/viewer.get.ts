import { countPendingProposals } from "@pma/db";

/**
 * Who's visiting and what they may do, so pages show the right controls
 * (ADR 0012). The server checks again on every write.
 * @param event The current request.
 * @returns Role, abilities, and for admins how many proposals wait.
 */
export default defineEventHandler(async (event) => {
  const viewer = describeViewer(await getSignIn(event));
  const pendingReviews = viewer.abilities.includes("review")
    ? await countPendingProposals(useDb(event))
    : 0;
  return { ...viewer, pendingReviews };
});
