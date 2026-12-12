import { listJurisdictions } from "@pma/db";

/**
 * Every jurisdiction, with its division and number of bodies.
 * @param event The current request.
 * @returns Jurisdictions ordered by division, then name.
 */
export default defineEventHandler(async (event) => {
  const jurisdictions = await listJurisdictions(useDb(event));
  return jurisdictions.map((j) =>
    Object.assign(j, { path: jurisdictionPath(j) }),
  );
});
