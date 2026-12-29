/**
 * Read helpers for divisions, jurisdictions and bodies. Pages and
 * API routes call these instead of writing queries inline.
 */
import { profileFor } from "@pma/legal";

import { placeState, trackingFor } from "./directory.ts";
import type { Db } from "./index.ts";
import type {
  BodyClassification,
  JurisdictionClassification,
} from "./schema.ts";
import { parseTypeId } from "./typeid.ts";

export interface JurisdictionSummary {
  id: string;
  name: string;
  classification: JurisdictionClassification;
  divisionId: string;
  divisionName: string;
  /** Lowercase postal code. */
  state: string;
  bodyCount: number;
  /** 1 when an enabled source covers one of its bodies. */
  tracking: number;
}

export interface BodySummary {
  id: string;
  name: string;
  classification: BodyClassification;
  parentId: string | null;
  dissolutionDate: string | null;
}

export interface JurisdictionDetail {
  id: string;
  name: string;
  classification: JurisdictionClassification;
  description: string | null;
  url: string | null;
  foundingDate: string | null;
  dissolutionDate: string | null;
  division: { id: string; name: string; censusGeoid: string | null };
  /** The name of the state it lies in; `null` outside the US. */
  state: string | null;
  bodies: BodySummary[];
}

/**
 * Every jurisdiction with its division and number of bodies, ordered by
 * division and then name.
 * @param db The database.
 * @returns One summary per jurisdiction.
 */
export async function listJurisdictions(
  db: Db,
): Promise<JurisdictionSummary[]> {
  return await db
    .selectFrom("jurisdiction as j")
    .innerJoin("division", "division.id", "j.division_id")
    .leftJoin("jurisdiction_directory as d", (join) =>
      join.onRef("d.jurisdiction_id", "=", "j.id").on("d.retired", "=", 0),
    )
    .leftJoin("body as b", "b.jurisdiction_id", "j.id")
    .select((eb) => [
      "j.id",
      "j.name",
      "j.classification",
      "division.id as divisionId",
      "division.name as divisionName",
      placeState.as("state"),
      eb.fn.count<number>("b.id").as("bodyCount"),
      trackingFor("j.id").as("tracking"),
    ])
    .groupBy("j.id")
    .orderBy("division.name")
    .orderBy("j.name")
    .execute();
}

/**
 * One jurisdiction with its division and bodies.
 * @param db The database.
 * @param id A jurisdiction TypeID, such as from a URL.
 * @returns The jurisdiction, or `undefined` if the ID is malformed or unknown.
 */
export async function getJurisdiction(
  db: Db,
  id: string,
): Promise<JurisdictionDetail | undefined> {
  if (!parseTypeId(id, "jurisdiction")) return undefined;
  const row = await db
    .selectFrom("jurisdiction as j")
    .innerJoin("division as d", "d.id", "j.division_id")
    .select([
      "j.id",
      "j.name",
      "j.classification",
      "j.description",
      "j.url",
      "j.founding_date as foundingDate",
      "j.dissolution_date as dissolutionDate",
      "d.id as divisionId",
      "d.name as divisionName",
      "d.census_geoid as censusGeoid",
    ])
    .where("j.id", "=", id)
    .executeTakeFirst();
  if (!row) return undefined;
  const bodies = await db
    .selectFrom("body")
    .select([
      "id",
      "name",
      "classification",
      "parent_id as parentId",
      "dissolution_date as dissolutionDate",
    ])
    .where("jurisdiction_id", "=", id)
    .orderBy("name")
    .execute();
  const { divisionId, divisionName, censusGeoid, ...jurisdiction } = row;
  return Object.assign(jurisdiction, {
    division: { id: divisionId, name: divisionName, censusGeoid },
    state: profileFor(divisionId)?.name ?? null,
    bodies,
  });
}

/**
 * Turns a name into the readable part of a URL. Lookups never use it: it only
 * decorates the ID, and a stale one redirects to the current one.
 * @param name A record's current name.
 * @returns Lowercase ASCII words joined by hyphens, such as
 *   `"clackamas-county-coordinating-committee-c4"`.
 */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replaceAll(/[̀-ͯ]/gu, "")
    .toLowerCase()
    .replaceAll("&", " and ")
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "");
}

/** A body to filter by, with its jurisdiction. */
export interface SearchBodyOption {
  id: string;
  name: string;
  jurisdictionId: string;
  jurisdictionName: string;
}

/**
 * Every body, for the search page's filters.
 * @param db The database.
 * @returns Bodies ordered by jurisdiction name, then body name.
 */
export function listSearchBodies(db: Db): Promise<SearchBodyOption[]> {
  return db
    .selectFrom("body as b")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select([
      "b.id",
      "b.name",
      "j.id as jurisdictionId",
      "j.name as jurisdictionName",
    ])
    .orderBy("j.name")
    .orderBy("b.name")
    .execute();
}
