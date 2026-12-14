import { createTranscriptionWorker } from "@pma/db";
import { z } from "zod";

const workerForm = z.object({
  name: z.string().trim().min(1, "Name the computer").max(80),
});

/**
 * Lets a computer claim transcription jobs, and makes its token.
 * @param event The current request; the body is `{ name }`.
 * @returns The worker's ID and token, which can't be read again.
 */
export default defineEventHandler(
  async (event): Promise<{ id: string; token: string }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    const admin = event.context.admin ?? (await requireAdmin(event));
    const parsed = workerForm.safeParse(await readBody(event));
    if (!parsed.success) {
      throw createError({
        statusCode: 422,
        statusMessage: "The worker has problems",
        data: { issues: parsed.error.issues.map((i) => i.message) },
      });
    }
    const created = await createTranscriptionWorker(useDb(event), {
      name: parsed.data.name,
      createdBy: admin.id,
      now: new Date(),
    });
    setResponseStatus(event, 201);
    return created;
  },
);
