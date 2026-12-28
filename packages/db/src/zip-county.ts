/** Finds the counties a ZIP code is in, in the Census Bureau's 2020 data. */
import { sql } from "kysely";

import type { Db } from "./index.ts";

/** Smallest share of a ZIP worth a link; below it, few people live there. */
const minShare = 0.01;

/** A county or its equivalent. */
export interface County {
  /** Lowercase postal code. */
  state: string;
  /** Three digits, unique only within the state. */
  fips: string;
  name: string;
}

/** The county shown for a ZIP, and the others it's in. */
export interface ZipCounty extends County {
  /** Whether no other county has more of the ZIP. */
  largest: boolean;
  /** The ZIP's other counties, largest share first. */
  others: County[];
}

/**
 * Places a ZIP in the county with most of it, or in another of its counties
 * that the visitor switched to.
 * @param db The database.
 * @param zip Five digits.
 * @param picked The county switched to, if any; ignored when the ZIP isn't in it.
 * @param picked.state Lowercase postal code.
 * @param picked.fips Three digits.
 * @returns The county, or `undefined` for a ZIP that isn't listed.
 */
export async function findZipCounty(
  db: Db,
  zip: string,
  picked: { state: string; fips: string } | null,
): Promise<ZipCounty | undefined> {
  const { rows } = await sql<County & { share: number }>`
    SELECT z.state, z.county_fips AS fips, c.name, z.share
    FROM zip_county z
    JOIN county c ON c.state = z.state AND c.county_fips = z.county_fips
    WHERE z.zip = ${zip}
    ORDER BY z.share DESC, z.state, z.county_fips`.execute(db);
  const shown =
    rows.find((r) => r.state === picked?.state && r.fips === picked.fips) ??
    rows[0];
  if (!shown) return undefined;
  const { state, fips, name } = shown;
  return {
    state,
    fips,
    name,
    largest: shown === rows[0],
    others: rows
      .filter((r) => r !== shown && r.share >= minShare)
      .map((r) => ({ state: r.state, fips: r.fips, name: r.name })),
  };
}

/**
 * The name a county goes by in the national directory, which division IDs
 * are matched with.
 * @param db The database.
 * @param county The county.
 * @returns Its name in capitals, without its kind, if it's listed.
 */
export async function directoryCountyArea(
  db: Db,
  county: County,
): Promise<string | null> {
  const row = await db
    .selectFrom("jurisdiction_directory")
    .select("county_area")
    .where("state", "=", county.state)
    .where("county_fips", "=", county.fips)
    .where("retired", "=", 0)
    .limit(1)
    .executeTakeFirst();
  return row?.county_area ?? null;
}
