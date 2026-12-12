import { listProblemLinks, type ProblemLink } from "@pma/db";

/**
 * Artifacts whose published link is broken or moved (#31), for the admin
 * links page.
 * @param event The current request.
 * @returns The links, broken first, with meeting paths.
 */
export default defineEventHandler(
  async (event): Promise<(ProblemLink & { meetingPath: string })[]> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const links = await listProblemLinks(useDb(event));
    return links.map((l) =>
      Object.assign(l, { meetingPath: meetingPath(l.meeting) }),
    );
  },
);
