/**
 * Kysely table types for the national directory. Part of `schema.ts`, split
 * for length.
 */
import type { Generated } from "kysely";

import type { JurisdictionClassification } from "./schema.ts";

/** The reference government behind a coverage request (ADR 0018). */
export interface DirectoryTable {
  id: Generated<number>;
  source: Generated<"census">;
  census_id: string;
  verified_division_id: string | null;
  name: string;
  kind: JurisdictionClassification;
  state: string;
  county_area: string | null;
  county_fips: string | null;
  place_fips: string | null;
  function_name: string | null;
  website: string | null;
  active: number;
  parent_id: string | null;
  parent_name: string | null;
  /** Residents of a county, city or township. */
  population: number | null;
  /** Students in a school district. */
  enrollment: number | null;
  words: string;
  release: number;
  retired: Generated<number>;
  jurisdiction_id: string | null;
}

/** A county or its equivalent, by the directory's codes. */
export interface CountyTable {
  state: string;
  /** Three digits, unique only within the state. */
  county_fips: string;
  /** With its kind, e.g. `Clackamas County`. */
  name: string;
}

/** One of the counties a ZIP code is in. */
export interface ZipCountyTable {
  zip: string;
  state: string;
  county_fips: string;
  /** Fraction of the ZIP's land, or in Connecticut of its people. */
  share: number;
}
