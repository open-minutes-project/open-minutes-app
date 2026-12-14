import {
  getBackgroundWork,
  type BackgroundWorkOverview,
  type BackgroundWorkRun,
} from "@pma/db";

import { meetingPath } from "../../../utils/paths";
import { transcriptionLimits } from "../../../utils/transcription-limits";

/** A run as the `/admin` console links and displays it. */
interface AdminJobRun extends BackgroundWorkRun {
  targetPath: string | null;
}

/**
 * Adds the admin page link for a run's target.
 * @param run The run.
 * @returns The run with its target path.
 */
function withTargetPath(run: BackgroundWorkRun): AdminJobRun {
  let targetPath: string | null = null;
  if (run.kind === "import" && run.targetId) {
    targetPath = `/admin/sources/${run.targetId}`;
  } else if (run.kind === "transcription" && run.targetMeeting) {
    targetPath = `${meetingPath(run.targetMeeting)}#transcript`;
  }
  return { ...run, targetPath };
}

/**
 * The Background work console's three sections in one response.
 * @param event The current request.
 * @returns Current and recent runs plus their summary context.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{
    imports: Omit<BackgroundWorkOverview["imports"], "current" | "recent"> & {
      current: AdminJobRun[];
      recent: AdminJobRun[];
    };
    transcriptions: Omit<
      BackgroundWorkOverview["transcriptions"],
      "current" | "recent"
    > & {
      current: AdminJobRun[];
      recent: AdminJobRun[];
    };
    linkChecks: Omit<
      BackgroundWorkOverview["linkChecks"],
      "current" | "recent"
    > & {
      current: AdminJobRun[];
      recent: AdminJobRun[];
    };
  }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    setResponseHeader(event, "cache-control", "no-store");
    const env = event.context.cloudflare?.env ?? {};
    const overview = await getBackgroundWork(useDb(event), {
      now: new Date(),
      limits: transcriptionLimits(env),
    });
    return {
      imports: {
        ...overview.imports,
        current: overview.imports.current.map(withTargetPath),
        recent: overview.imports.recent.map(withTargetPath),
      },
      transcriptions: {
        ...overview.transcriptions,
        current: overview.transcriptions.current.map(withTargetPath),
        recent: overview.transcriptions.recent.map(withTargetPath),
      },
      linkChecks: {
        ...overview.linkChecks,
        current: overview.linkChecks.current.map(withTargetPath),
        recent: overview.linkChecks.recent.map(withTargetPath),
      },
    };
  },
);
