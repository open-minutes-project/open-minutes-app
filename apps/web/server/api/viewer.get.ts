import { countPendingProposals, readerSuggestionsOpen } from "@pma/db";

/**
 * Who's visiting and what they may do, so pages show the right controls
 * (ADR 0012). The server checks again on every write.
 * @param event The current request.
 * @returns Role, abilities, whether readers may send suggestions, and for
 *   admins how many proposals wait.
 */
export default defineEventHandler(async (event) => {
  const viewer = describeViewer(await getSignIn(event));
  const db = useDb(event);
  const [pendingReviews, readerSuggestions] = await Promise.all([
    viewer.abilities.includes("review") ? countPendingProposals(db) : 0,
    readerSuggestionsOpen(db),
  ]);
  const abilities =
    viewer.role === "reader" && !readerSuggestions
      ? viewer.abilities.filter((a) => !a.startsWith("suggest:"))
      : viewer.abilities;
  return { ...viewer, abilities, readerSuggestions, pendingReviews };
});
