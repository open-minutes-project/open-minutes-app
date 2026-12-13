import { getBackfillReview, type BackfillReview } from "@pma/db";

/**
 * The recordings backfill review (#55): dataset videos no meeting matched,
 * and meetings in the same years with no recording.
 * @param event The current request.
 * @returns Both lists, with meeting paths.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{
    unmatched: BackfillReview["unmatched"];
    withoutVideo: (BackfillReview["withoutVideo"][number] & {
      path: string;
    })[];
  }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const review = await getBackfillReview(useDb(event));
    return {
      unmatched: review.unmatched,
      withoutVideo: review.withoutVideo.map((m) =>
        Object.assign(m, { path: meetingPath(m) }),
      ),
    };
  },
);
