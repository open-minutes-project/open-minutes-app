import { getAdminOverview, type AdminOverview } from "@pma/db";

import {
  withTargetPath,
  type AdminActivityRun,
} from "../../utils/admin-activity";
import { transcriptionLimits } from "../../utils/transcription-limits";

/** The Overview, with links for its stuck and failed runs. */
type AdminOverviewResponse = Omit<AdminOverview, "attention"> & {
  attention: Omit<AdminOverview["attention"], "failedRuns" | "stuckRuns"> & {
    failedRuns: AdminActivityRun[];
    stuckRuns: AdminActivityRun[];
  };
};

/**
 * The admin Overview: the health of every kind of background work and what
 * needs attention.
 * @param event The current request.
 * @returns Counts, backfills, transcription budget and attention items.
 */
export default defineEventHandler(
  async (event): Promise<AdminOverviewResponse> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    setResponseHeader(event, "cache-control", "no-store");
    const env = event.context.cloudflare?.env ?? {};
    const overview = await getAdminOverview(useDb(event), {
      now: new Date(),
      limits: transcriptionLimits(env),
    });
    return {
      ...overview,
      attention: {
        ...overview.attention,
        failedRuns: overview.attention.failedRuns.map(withTargetPath),
        stuckRuns: overview.attention.stuckRuns.map(withTargetPath),
      },
    };
  },
);
