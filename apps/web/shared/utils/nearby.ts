/**
 * The place the home page's "near you" section is about: one the visitor
 * picked, kept in a cookie, or Cloudflare's estimate from their IP address.
 * Only `/api/nearby` reads either, so cached pages stay the same for everyone.
 */
import { states } from "@pma/legal";

/** The cookie that keeps a visitor's pick, as `or` or `or~Happy Valley`. */
export const placeCookie = "place";

/** How long a pick lasts: a year, in seconds. */
export const placeMaxAge = 60 * 60 * 24 * 365;

/** Longest city name kept; the longest in the US is about half this. */
export const cityMaxLength = 80;

/** A state or DC, and a city or town in it when known. */
export interface NearbyPlace {
  /** Lowercase postal code, e.g. `or`. */
  state: string;
  city: string | null;
}

const stateCodes = new Set(states.map((s) => s.code));

/**
 * A place from its parts, wherever they came from.
 * @param state Postal code, in either case.
 * @param city City or town name, if known.
 * @returns The place, or `null` outside the 50 states and DC.
 */
export function toPlace(state: unknown, city: unknown): NearbyPlace | null {
  const code = typeof state === "string" ? state.trim().toLowerCase() : "";
  if (!stateCodes.has(code)) return null;
  const name =
    typeof city === "string" ? city.trim().slice(0, cityMaxLength).trim() : "";
  return { state: code, city: name || null };
}

/**
 * Reads the cookie's value.
 * @param value Whatever was sent.
 * @returns The place, or `null` for anything unknown.
 */
export function parsePlace(value: unknown): NearbyPlace | null {
  if (typeof value !== "string") return null;
  const at = value.indexOf("~");
  return at === -1
    ? toPlace(value, null)
    : toPlace(value.slice(0, at), value.slice(at + 1));
}

/**
 * Writes the cookie's value.
 * @param place The place picked.
 * @returns A value {@link parsePlace} reads back.
 */
export function formatPlace(place: NearbyPlace): string {
  return place.city ? `${place.state}~${place.city}` : place.state;
}

/**
 * Cloudflare's estimate of where a request came from. Often wrong about the
 * city, on mobile networks and VPNs above all, so pages call it a guess.
 * @param cf The request's `cf` properties; absent outside Workers.
 * @returns The place, or `null` when unknown or outside the US.
 */
export function placeFromCf(
  cf:
    | { country?: unknown; regionCode?: unknown; city?: unknown }
    | null
    | undefined,
): NearbyPlace | null {
  return cf?.country === "US" ? toPlace(cf.regionCode, cf.city) : null;
}
