import { listSaved, maxSaved, savedPageSize } from "@pma/db";

import { passageHref } from "../../../app/utils/transcript-anchors";

/**
 * What the signed-in person saved, for their page only.
 * @param event The current request; `page` counts from 1.
 * @returns A page of it by meeting, latest first, with each moment's words as
 *   the transcript has them now, and the most an account can save.
 */
export default defineEventHandler(async (event) => {
  const user = await savedOwner(event);
  const db = useDb(event);
  const asked = Number(getQuery(event).page);
  const lastPage = Math.ceil(maxSaved / savedPageSize);
  const page = Number.isInteger(asked)
    ? Math.min(Math.max(asked, 1), lastPage)
    : 1;
  const { total, groups } = await listSaved(db, user.id, page);
  const found = await findSavedMoments(
    db,
    groups.filter((group) => group.meeting !== null),
  );
  return {
    max: maxSaved,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / savedPageSize)),
    groups: groups.map(({ meetingId, meeting, whole, moments }) => {
      const path = meeting && meetingPath(meeting);
      return {
        meetingId,
        whole,
        meeting: meeting && path ? { ...meeting, path } : null,
        moments: moments.map(({ artifactId, start }) => {
          const now = found.get(artifactId)?.get(start) ?? null;
          return {
            key: `${artifactId}-${start}`,
            artifactId,
            start,
            now,
            href:
              path &&
              (now
                ? passageHref(path, artifactId, now.start)
                : `${path}?moment=gone`),
          };
        }),
      };
    }),
  };
});
