/** How the home page words the county it shows for a ZIP code. */
import type { ZipCounty } from "@pma/db";

import type { NearbyPlace } from "./nearby.ts";

/** What `/api/nearby` says about where the visitor is. */
export interface NearbyWhere {
  place: NearbyPlace;
  /** Whether the visitor picked the place, rather than it being a guess. */
  picked: boolean;
  scope: "local" | "state";
  county: ZipCounty | null;
}

/**
 * Names the county shown and how much of the ZIP it has.
 * @param near The place, how it was found and its county.
 * @returns A sentence, or `null` without a county.
 */
export function countyNote(near: NearbyWhere): string | null {
  const { county, picked, place, scope } = near;
  if (!county) return null;
  const { name, largest, others } = county;
  const isSplit = largest && others.length > 0;
  // A guess is headed by its city, so the ZIP needs naming.
  const zip = picked ? "this ZIP" : `ZIP code ${place.zip}`;
  if (scope === "local") {
    return `Showing ${name}${isSplit ? `, the largest part of ${zip}` : ""}.`;
  }
  if (isSplit) return `The largest part of ${zip} is in ${name}.`;
  const part = others.length > 0 ? `Part of ${zip}` : zip;
  return `${part.charAt(0).toUpperCase()}${part.slice(1)} is in ${name}.`;
}

/**
 * What to look the visitor's place up by in the finder, which doesn't
 * understand ZIP codes.
 * @param near The place and its county.
 * @returns The city or county, or `null` for just the state.
 */
export function finderName(
  near: Pick<NearbyWhere, "place" | "county">,
): string | null {
  if (near.place.city) return near.place.city;
  const name = near.county?.name ?? null;
  // These exist for statistics only, so no government goes by the name.
  return name && /(?:Planning Region|Census Area)$/u.test(name) ? null : name;
}
