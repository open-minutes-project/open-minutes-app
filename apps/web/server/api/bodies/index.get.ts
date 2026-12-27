import {
  listBodyDirectory,
  type BodyDirectoryPage,
  type BodyDirectoryRow,
} from "@pma/db";

import { parseFindQuery } from "../../../shared/utils/find-query.ts";

interface BodyDirectoryApiRow extends Omit<
  BodyDirectoryRow,
  "jurisdiction" | "parent"
> {
  path: string;
  jurisdiction: BodyDirectoryRow["jurisdiction"] & { path: string };
  parent: (NonNullable<BodyDirectoryRow["parent"]> & { path: string }) | null;
}

interface BodyDirectoryApiPage extends Omit<BodyDirectoryPage, "rows"> {
  rows: BodyDirectoryApiRow[];
}

/**
 * Adds canonical page paths without changing the database result.
 * @param row One directory row from the database.
 * @returns A fresh API row with links for the body, place and parent.
 */
function toApiRow(row: BodyDirectoryRow): BodyDirectoryApiRow {
  return {
    id: row.id,
    name: row.name,
    classification: row.classification,
    dissolutionDate: row.dissolutionDate,
    isSoleBody: row.isSoleBody,
    path: bodyPath(row),
    jurisdiction: {
      id: row.jurisdiction.id,
      name: row.jurisdiction.name,
      path: jurisdictionPath(row.jurisdiction),
    },
    parent: row.parent
      ? {
          id: row.parent.id,
          name: row.parent.name,
          path: bodyPath(row.parent),
        }
      : null,
  };
}

/**
 * One bounded page of public bodies, ordered by current name. `q` searches
 * body, place and area names; `state` and `kind` narrow by place; `dissolved=1`
 * includes dissolved bodies; `page` selects a 1-based page of 25.
 * @param event The current request.
 * @returns Matching rows with canonical paths, plus the total and page.
 */
export default defineEventHandler(async (event) => {
  const query = parseFindQuery(getQuery(event));
  const found = await listBodyDirectory(useDb(event), query);
  return {
    total: found.total,
    page: found.page,
    pageSize: found.pageSize,
    rows: found.rows.map(toApiRow),
  } satisfies BodyDirectoryApiPage;
});
