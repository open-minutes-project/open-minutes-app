import {
  getArchiveSummary,
  listProblemLinks,
  listProblemPressLinks,
  type ArchiveSummary,
  type ProblemLink,
  type ProblemPressLink,
} from "@pma/db";

/**
 * Artifacts and press items whose published link is broken or moved, and
 * the Internet Archive backlog, for the admin Archive and links page.
 * @param event The current request.
 * @returns The links, broken first, artifacts with meeting paths.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{
    records: (ProblemLink & { meetingPath: string })[];
    press: ProblemPressLink[];
    archive: ArchiveSummary;
  }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const db = useDb(event);
    const [links, press, archive] = await Promise.all([
      listProblemLinks(db),
      listProblemPressLinks(db),
      getArchiveSummary(db),
    ]);
    return {
      records: links.map((l) =>
        Object.assign(l, { meetingPath: meetingPath(l.meeting) }),
      ),
      press,
      archive,
    };
  },
);
