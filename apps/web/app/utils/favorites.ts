import type { NearbyMeeting } from "@pma/db";

/** What the favorites routes that other pages use answer. */
export interface FavoritesApi {
  /** The IDs of the visitor's favorite bodies. */
  "/api/favorites/ids": string[];
  "/api/favorites/upcoming": {
    /** How many favorites they have. */
    total: number;
    meetings: (NearbyMeeting & { path: string })[];
  };
}
