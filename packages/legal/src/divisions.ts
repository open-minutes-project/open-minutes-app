/**
 * Places for jurisdictions added from the admin: Open Civic Data division IDs
 * minted from a state, a kind of jurisdiction and a name, and each state's
 * main time zone. OCD IDs follow the project's conventions where they exist
 * (`county:`, `place:`, `school_district:`); other kinds get a type of their
 * own, which OCD allows. An admin can always type a different ID.
 */
// cspell:ignore Adak
import { stateDivisionId } from "./profile.ts";

/** The kinds of jurisdiction a place can be. */
export type JurisdictionKind =
  | "state"
  | "county"
  | "city"
  | "township"
  | "school_district"
  | "special_district"
  | "regional"
  | "tribal";

const divisionType: Record<Exclude<JurisdictionKind, "state">, string> = {
  county: "county",
  city: "place",
  township: "township",
  school_district: "school_district",
  special_district: "special_district",
  regional: "region",
  tribal: "tribal_nation",
};

// Words a name carries that the division ID leaves out.
const dropped: Partial<Record<JurisdictionKind, RegExp>> = {
  county: /\b(?:county|parish|borough)\b/giu,
  city: /^(?:city|town|village|borough) of\b|\b(?:city|town|village)$/giu,
  township: /\btownship\b/giu,
  school_district: /\b(?:school district|public schools|schools)\b/giu,
};

/**
 * One OCD ID segment's value: lower case, spaces as underscores, and only
 * the characters OCD allows.
 * @param name The place's name.
 * @returns e.g. `happy_valley`.
 */
export function ocdSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replaceAll(/[̀-ͯ]/gu, "")
    .toLowerCase()
    .trim()
    .replaceAll(/\s+/gu, "_")
    .replaceAll(/[^a-z0-9._~'-]/gu, "")
    .replaceAll(/_+/gu, "_")
    .replaceAll(/^_|_$/gu, "");
}

/**
 * Mints the division ID of a jurisdiction's place.
 * @param state Two-letter state code, such as `or`.
 * @param kind The kind of jurisdiction.
 * @param name Its name, such as `City of Happy Valley`.
 * @returns e.g. `ocd-division/country:us/state:or/place:happy_valley`.
 */
export function ocdDivisionId(
  state: string,
  kind: JurisdictionKind,
  name: string,
): string {
  const parent = stateDivisionId(state.toLowerCase());
  if (kind === "state") return parent;
  const pattern = dropped[kind];
  const bare = pattern ? name.replaceAll(pattern, " ") : name;
  return `${parent}/${divisionType[kind]}:${ocdSlug(bare) || ocdSlug(name)}`;
}

/** The main zone of each state, by code; split states take their most populous. */
export const stateTimeZones: Readonly<Record<string, string>> = {
  al: "America/Chicago",
  ak: "America/Anchorage",
  az: "America/Phoenix",
  ar: "America/Chicago",
  ca: "America/Los_Angeles",
  co: "America/Denver",
  ct: "America/New_York",
  de: "America/New_York",
  dc: "America/New_York",
  fl: "America/New_York",
  ga: "America/New_York",
  hi: "Pacific/Honolulu",
  id: "America/Boise",
  il: "America/Chicago",
  in: "America/Indiana/Indianapolis",
  ia: "America/Chicago",
  ks: "America/Chicago",
  ky: "America/New_York",
  la: "America/Chicago",
  me: "America/New_York",
  md: "America/New_York",
  ma: "America/New_York",
  mi: "America/Detroit",
  mn: "America/Chicago",
  ms: "America/Chicago",
  mo: "America/Chicago",
  mt: "America/Denver",
  ne: "America/Chicago",
  nv: "America/Los_Angeles",
  nh: "America/New_York",
  nj: "America/New_York",
  nm: "America/Denver",
  ny: "America/New_York",
  nc: "America/New_York",
  nd: "America/Chicago",
  oh: "America/New_York",
  ok: "America/Chicago",
  or: "America/Los_Angeles",
  pa: "America/New_York",
  ri: "America/New_York",
  sc: "America/New_York",
  sd: "America/Chicago",
  tn: "America/Chicago",
  tx: "America/Chicago",
  ut: "America/Denver",
  vt: "America/New_York",
  va: "America/New_York",
  wa: "America/Los_Angeles",
  wv: "America/New_York",
  wi: "America/Chicago",
  wy: "America/Denver",
};

/** US zones an admin can pick, roughly east to west. */
export const usTimeZones: readonly string[] = [
  "America/New_York",
  "America/Detroit",
  "America/Indiana/Indianapolis",
  "America/Kentucky/Louisville",
  "America/Chicago",
  "America/Indiana/Knox",
  "America/North_Dakota/Center",
  "America/Denver",
  "America/Boise",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "America/Adak",
  "Pacific/Honolulu",
];
