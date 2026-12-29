import { decideMcpPlan } from "@pma/db";
import { z } from "zod";

const answer = z.strictObject({
  decision: z.enum(["approve", "reject"]),
  /** Proves the admin answered the plan they were shown. */
  digest: z.string().min(1),
});

/**
 * Approves or rejects a change a connected app asked for. An approval is for
 * that plan alone, works once and runs out. Only a person on the site can
 * give one.
 * @param event The current request; `id` is the plan.
 * @returns The plan's new status, and until when an approval works.
 */
export default defineEventHandler(
  async (event): Promise<{ status: string; expiresAt: string }> => {
    const admin = await requireAdminInPerson(event);
    const parsed = answer.safeParse(await readBody(event));
    if (!parsed.success) {
      throw createError({ statusCode: 422, statusMessage: "Invalid answer" });
    }
    const plan = await decideMcpPlan(
      useDb(event),
      getRouterParam(event, "id") ?? "",
      {
        approve: parsed.data.decision === "approve",
        digest: parsed.data.digest,
        actor: actorOf(admin),
        now: new Date(),
      },
    );
    if (!plan) {
      throw createError({
        statusCode: 409,
        statusMessage: "This change is no longer waiting for an answer",
      });
    }
    return { status: plan.status, expiresAt: plan.expiresAt };
  },
);
