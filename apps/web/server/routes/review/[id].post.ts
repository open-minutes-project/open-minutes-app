import type { Decision } from "../../utils/review";

const decisions = new Set<Decision>(["approve", "reject", "remove", "close"]);

/**
 * An admin approves, rejects or closes a proposal or report from `/review`.
 * A plain form post.
 * @param event The current request; `id` is the proposal; form fields
 *   `decision`, `note`, and for a wrong link `address` or `otherAddress`.
 * @returns A redirect back to the queue.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "review");
  const id = getRouterParam(event, "id") ?? "";
  const form = await readForm(event);
  const decision = form.decision as Decision;
  if (!decisions.has(decision)) {
    throw createError({ statusCode: 422, statusMessage: "Choose a decision" });
  }
  const note = (form.note ?? "").trim().slice(0, 2000);
  if (decision === "reject" && !note) {
    return sendRedirect(event, `/review?error=note&id=${id}#${id}`, 303);
  }
  const url = (form.otherAddress || form.address || "").trim();
  try {
    await decideProposal(event, user, id, decision, note, {
      ids: form.requests?.split(",") ?? [],
      url,
    });
  } catch (error) {
    const { data } = error as { data?: { field?: string } };
    if (data?.field !== "address") throw error;
    return sendRedirect(event, `/review?error=address&id=${id}#${id}`, 303);
  }
  return sendRedirect(event, `/review?done=${decision}`, 303);
});
