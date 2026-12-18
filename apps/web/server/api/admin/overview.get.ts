import {
  getAdminOverview,
  getArchiveSummary,
  listSchedulePauses,
  SCHEDULES,
  type AdminOverview,
  type ArchiveSummary,
} from "@pma/db";

import {
  withTargetPath,
  type AdminActivityRun,
} from "../../utils/admin-activity";
import { transcriptionLimits } from "../../utils/transcription-limits";

/** A paused switch, as the Overview lists it. */
interface PausedSchedule {
  label: string;
  at: string;
  by: string | null;
}

/** The Overview, with links for its stuck and failed runs. */
type AdminOverviewResponse = Omit<AdminOverview, "attention"> & {
  archive: ArchiveSummary;
  attention: Omit<AdminOverview["attention"], "failedRuns" | "stuckRuns"> & {
    failedRuns: AdminActivityRun[];
    stuckRuns: AdminActivityRun[];
    paused: PausedSchedule[];
  };
};

/** Each switch's name on the Overview. */
const PAUSE_LABELS: Record<string, string> = {
  all: "All scheduled work",
  ...Object.fromEntries(SCHEDULES.map((s) => [s.key, s.label])),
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
    const db = useDb(event);
    const [overview, pauses, archive] = await Promise.all([
      getAdminOverview(db, {
        now: new Date(),
        limits: transcriptionLimits(env),
      }),
      listSchedulePauses(db),
      getArchiveSummary(db),
    ]);
    return {
      ...overview,
      archive,
      attention: {
        ...overview.attention,
        failedRuns: overview.attention.failedRuns.map(withTargetPath),
        stuckRuns: overview.attention.stuckRuns.map(withTargetPath),
        paused: Object.entries(pauses).flatMap(([target, pause]) =>
          pause
            ? [
                {
                  label: PAUSE_LABELS[target] ?? target,
                  at: pause.at,
                  by: pause.by?.name ?? null,
                },
              ]
            : [],
        ),
      },
    };
  },
);
