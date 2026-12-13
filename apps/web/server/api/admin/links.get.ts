import {
  listProblemLinks,
  listProblemPressLinks,
  type ProblemLink,
  type ProblemPressLink,
} from "@pma/db";

/**
 * Artifacts and press items whose published link is broken or moved (#31,
 * #33), for the admin links page.
 * @param event The current request.
 * @returns The links, broken first, artifacts with meeting paths.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{
    records: (ProblemLink & { meetingPath: string })[];
    press: ProblemPressLink[];
  }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const db = useDb(event);
    const [links, press] = await Promise.all([
      listProblemLinks(db),
      listProblemPressLinks(db),
    ]);
    return {
      records: links.map((l) =>
        Object.assign(l, { meetingPath: meetingPath(l.meeting) }),
      ),
      press,
    };
  },
);
