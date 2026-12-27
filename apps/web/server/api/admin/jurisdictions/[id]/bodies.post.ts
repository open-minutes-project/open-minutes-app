import { BODY_CLASSIFICATIONS, buildAddBody, parseTypeId } from "@pma/db";
import { z } from "zod";

const bodyForm = z.strictObject({
  name: z.string().trim().min(1, "Enter the body's name").max(200),
  classification: z.enum(BODY_CLASSIFICATIONS, {
    message: "Choose a valid type",
  }),
  governing: z.boolean().default(false),
  url: z
    .url({ protocol: /^https?$/u, message: "Website: enter a full address" })
    .or(z.literal(""))
    .default(""),
});

/**
 * Adds one public body to a place that's already here. Its meetings are
 * imported once a source maps to it.
 * @param event The current request; `id` is a jurisdiction TypeID.
 * @returns The new body's ID and page.
 */
export default defineEventHandler(
  async (event): Promise<{ id: string; path: string }> => {
    const admin = event.context.admin ?? (await requireAdmin(event));
    const jurisdictionId = getRouterParam(event, "id") ?? "";
    const parsed = bodyForm.safeParse(await readBody(event));
    if (!parsed.success) {
      throw createError({
        statusCode: 422,
        statusMessage: "The body has problems",
        data: { issues: parsed.error.issues.map((i) => i.message) },
      });
    }
    const { name, url } = parsed.data;
    const plan = parseTypeId(jurisdictionId, "jurisdiction")
      ? await buildAddBody(
          useDb(event),
          { ...parsed.data, jurisdictionId, url: url || null },
          { actor: actorOf(admin), now: new Date().toISOString() },
        )
      : { problem: "no_place" as const };
    if ("problem" in plan) {
      throw plan.problem === "duplicate"
        ? createError({
            statusCode: 409,
            statusMessage: "This place already has a body with that name",
          })
        : createError({
            statusCode: 404,
            statusMessage: "No such jurisdiction",
          });
    }
    await runBatch(event, plan.statements);
    setResponseStatus(event, 201);
    return { id: plan.id, path: bodyPath({ id: plan.id, name }) };
  },
);
