import { search } from "@pma/db";

import { resultLinks } from "../../utils/search-links";
import { readSearchQuery } from "../../utils/search-query";

/**
 * Full-text search over meetings, agenda items, document titles and
 * transcripts, grouped by meeting. `readSearchQuery` lists the parameters.
 * @param event The current request.
 * @returns One page of meetings with their best matches, each with the path of
 *   the page to open. With `meeting`, one page of that meeting's matches.
 */
export default defineEventHandler(async (event) => {
  const params = readSearchQuery(getQuery(event));
  const found = await search(useDb(event), params);
  return Object.assign(found, {
    groups: found.groups.map((group) => {
      const path = meetingPath(group.meeting);
      return Object.assign(group, {
        path,
        results: group.results.map((r) =>
          Object.assign(r, resultLinks(r, path, params.query)),
        ),
      });
    }),
  });
});
