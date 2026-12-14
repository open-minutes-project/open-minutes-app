import { isTranscriptionEngine, setTranscriptionEngine } from "@pma/db";

/**
 * Chooses the engine new transcription jobs go to.
 * @param event The current request; the body is `{ engine }`.
 * @returns The engine.
 */
export default defineEventHandler(
  async (event): Promise<{ engine: string }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const body = await readBody<{ engine?: unknown }>(event);
    if (!isTranscriptionEngine(body?.engine)) {
      throw createError({ statusCode: 422, statusMessage: "Choose an engine" });
    }
    await setTranscriptionEngine(useDb(event), body.engine);
    return { engine: body.engine };
  },
);
