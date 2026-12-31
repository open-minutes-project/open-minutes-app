import { addRecordingChannel, parseChannelId } from "@pma/db";
import { z } from "zod";

const channelForm = z.strictObject({
  bodyId: z.string().min(1, "Choose a body"),
  channelId: z.string().transform((text, ctx) => {
    const id = parseChannelId(text);
    if (id !== undefined) return id;
    ctx.addIssue({
      code: "custom",
      message:
        "Channel or playlist: use its address, or its ID starting UC or PL",
    });
    return z.NEVER;
  }),
  titleIncludes: z
    .string()
    .trim()
    .min(1, "Enter text every recording's title has"),
  lookbackDays: z.int().min(1).max(365),
});

/**
 * Adds a YouTube channel or playlist where a body posts its recordings.
 * @param event The current request.
 * @returns The channel's ID.
 */
export default defineEventHandler(async (event): Promise<{ id: string }> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const parsed = channelForm.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({
      statusCode: 422,
      statusMessage: "The channel has problems",
      data: { issues: parsed.error.issues.map((i) => i.message) },
    });
  }
  const db = useDb(event);
  const body = await db
    .selectFrom("body")
    .select("id")
    .where("id", "=", parsed.data.bodyId)
    .executeTakeFirst();
  if (!body) {
    throw createError({
      statusCode: 422,
      statusMessage: "The channel has problems",
      data: { issues: ["Choose a body"] },
    });
  }
  const id = await addRecordingChannel(db, {
    ...parsed.data,
    platform: "youtube",
  }).catch(() => {
    throw createError({
      statusCode: 422,
      statusMessage: "The channel has problems",
      data: { issues: ["This body already has that channel"] },
    });
  });
  setResponseStatus(event, 201);
  return { id };
});
