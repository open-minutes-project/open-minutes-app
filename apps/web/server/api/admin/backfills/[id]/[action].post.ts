import { changeBackfill, getBackfill, parseTypeId } from "@pma/db";

const ACTIONS = ["pause", "resume", "cancel"] as const;

const PAST = { pause: "paused", resume: "resumed", cancel: "cancelled" };

/**
 * Pauses, resumes or cancels a backfill. A resumed backfill's next chunk is
 * queued at once.
 * @param event The current request; `id` is a backfill TypeID, `action` one
 *   of pause, resume or cancel.
 * @returns The backfill's new status.
 */
export default defineEventHandler(
  async (event): Promise<{ status: string }> => {
    const admin = event.context.admin ?? (await requireAdmin(event));
    const db = useDb(event);
    const id = getRouterParam(event, "id") ?? "";
    const action = getRouterParam(event, "action") ?? "";
    if (!(ACTIONS as readonly string[]).includes(action)) {
      throw createError({ statusCode: 404, statusMessage: "No such action" });
    }
    const backfill = parseTypeId(id, "source_backfill")
      ? await getBackfill(db, id)
      : undefined;
    if (!backfill) {
      throw createError({ statusCode: 404, statusMessage: "No such backfill" });
    }
    if (action === "resume")
      await requireEnabledSource(event, backfill.source_id);
    const { d1 } = jobQueueBindings(event);
    let status;
    try {
      status = await changeBackfill(d1, db, {
        id,
        action: action as (typeof ACTIONS)[number],
        actor: actorOf(admin),
        now: new Date().toISOString(),
      });
    } catch (error) {
      if (/UNIQUE constraint failed: source_backfill/iu.test(String(error))) {
        throw createError({
          statusCode: 409,
          statusMessage: "This source already has another backfill under way",
        });
      }
      throw error;
    }
    if (!status) {
      throw createError({
        statusCode: 409,
        statusMessage: `This backfill is ${backfill.status}, so it can't be ${PAST[action as (typeof ACTIONS)[number]]}`,
      });
    }
    if (status === "active") await queueAdminBackfillChunk(event, db, id);
    return { status };
  },
);
