import {
  buildSetSchedulePause,
  isSchedulePauseTarget,
  listSchedulePauses,
} from "@pma/db";
import { z } from "zod";

const body = z.object({
  target: z.string(),
  paused: z.boolean(),
});

/**
 * Pauses or resumes scheduled work: all of it, or one schedule. Running work
 * isn't stopped, and an admin can still run work now. Audited.
 * @param event The current request; the body names the switch and its state.
 * @returns The switch and its new state.
 */
export default defineEventHandler(
  async (event): Promise<{ target: string; paused: boolean }> => {
    const admin = event.context.admin ?? (await requireAdmin(event));
    const parsed = body.safeParse(await readBody(event));
    if (!parsed.success || !isSchedulePauseTarget(parsed.data.target)) {
      throw createError({ statusCode: 400, statusMessage: "No such schedule" });
    }
    const { target, paused } = parsed.data;
    const db = useDb(event);
    const current = (await listSchedulePauses(db))[target];
    if ((current !== null) === paused) {
      throw createError({
        statusCode: 409,
        statusMessage: paused ? "It's already paused" : "It isn't paused",
      });
    }
    await runBatch(
      event,
      buildSetSchedulePause(db, {
        target,
        paused,
        actor: actorOf(admin),
        at: new Date().toISOString(),
      }),
    );
    return { target, paused };
  },
);
