/**
 * The place the home page's "near you" section is about: one the visitor
 * picked, kept in a cookie, or Cloudflare's estimate from their IP address.
 * Only `/api/nearby` reads either, so cached pages stay the same for everyone.
 */
import { states } from "@pma/legal";

/**
 * The cookie that keeps a visitor's pick: `or`, `or~Happy Valley`,
 * `or~97035`, or `or~97035~051` for another of the ZIP's counties.
 */
export const placeCookie = "place";

/** How long a pick lasts: a year, in seconds. */
export const placeMaxAge = 60 * 60 * 24 * 365;

/** Longest city name kept; the longest in the US is about half this. */
export const cityMaxLength = 80;

/** A state or DC, and a city, town or ZIP code in it when known. */
export interface NearbyPlace {
  /** Lowercase postal code, e.g. `or`. */
  state: string;
  city: string | null;
  /** Five digits. A pick has a ZIP or a city; a guess can have both. */
  zip: string | null;
  /** The code of a county in `state` to show instead of the ZIP's largest. */
  county: string | null;
}

/** A ZIP code, with or without its last four digits, which are ignored. */
const zipPattern = /^(\d{5})(?:-\d{4})?$/u;

const stateCodes = new Set(states.map((s) => s.code));

/**
 * Reads a ZIP code.
 * @param value Whatever was sent or typed.
 * @returns Its five digits, or `null` for anything else.
 */
function toZip(value: unknown): string | null {
  return typeof value === "string"
    ? (zipPattern.exec(value.trim())?.[1] ?? null)
    : null;
}

/**
 * A place from its parts, wherever they came from.
 * @param state Postal code, in either case.
 * @param where City or town name or ZIP code, if known.
 * @returns The place, or `null` outside the 50 states and DC.
 */
export function toPlace(state: unknown, where: unknown): NearbyPlace | null {
  const code = typeof state === "string" ? state.trim().toLowerCase() : "";
  if (!stateCodes.has(code)) return null;
  const zip = toZip(where);
  const name =
    typeof where === "string" && !zip
      ? where.trim().slice(0, cityMaxLength).trim()
      : "";
  return { state: code, city: name || null, zip, county: null };
}

/**
 * Reads the cookie's value.
 * @param value Whatever was sent.
 * @returns The place, or `null` for anything unknown.
 */
export function parsePlace(value: unknown): NearbyPlace | null {
  if (typeof value !== "string") return null;
  const at = value.indexOf("~");
  if (at === -1) return toPlace(value, null);
  const state = value.slice(0, at);
  const where = value.slice(at + 1);
  const [, zip, county] = /^(\d{5})~(\d{3})$/u.exec(where) ?? [];
  const place = toPlace(state, zip ?? where);
  return place && county ? { ...place, county } : place;
}

/**
 * Writes the cookie's value.
 * @param place The place picked.
 * @returns A value {@link parsePlace} reads back.
 */
export function formatPlace(place: NearbyPlace): string {
  const { state, city, zip, county } = place;
  if (zip) return [state, zip, county].filter(Boolean).join("~");
  return city ? `${state}~${city}` : state;
}

/**
 * Cloudflare's estimate of where a request came from. Often wrong about the
 * city, on mobile networks and VPNs above all, so pages call it a guess.
 * @param cf The request's `cf` properties; absent outside Workers.
 * @returns The place, or `null` when unknown or outside the US.
 */
export function placeFromCf(
  cf:
    | {
        country?: unknown;
        regionCode?: unknown;
        city?: unknown;
        postalCode?: unknown;
      }
    | null
    | undefined,
): NearbyPlace | null {
  if (cf?.country !== "US") return null;
  const place = toPlace(cf.regionCode, cf.city);
  return place && { ...place, zip: toZip(cf.postalCode) };
}
