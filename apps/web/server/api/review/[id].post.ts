import { z } from "zod";

const decisionForm = z.strictObject({
  decision: z.enum(["approve", "reject", "remove", "close"]),
  note: z.string().trim().max(2000).default(""),
  url: z.string().trim().max(2000).default(""),
  requestIds: z.array(z.string().max(50)).max(100).default([]),
});

/**
 * Decides a proposal, report or tracking request, as the `/review` form
 * does, for callers that send JSON.
 * @param event The current request; `id` is the proposal. For a place
 *   or link several people wrote about, `requestIds` are the others to
 *   decide with it. `url` is the right address for a wrong link.
 * @returns The proposal and the decision.
 */
export default defineEventHandler(
  async (event): Promise<{ id: string; decision: string }> => {
    const user = await requireCan(event, "review");
    const id = getRouterParam(event, "id") ?? "";
    const parsed = decisionForm.safeParse(await readBody(event));
    if (!parsed.success) {
      throw createError({
        statusCode: 422,
        statusMessage: "The decision has problems",
        data: { issues: parsed.error.issues.map((i) => i.message) },
      });
    }
    const { decision, note, url, requestIds } = parsed.data;
    const others = requestIds.filter((other) => other !== id);
    await decideProposal(event, user, id, decision, note, {
      ids: others,
      url,
    });
    return { id, decision };
  },
);
