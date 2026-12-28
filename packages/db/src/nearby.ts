/** What's tracked around a visitor's city or state, for the home page. */
import { sql } from "kysely";

import { directoryWords } from "./directory-text.ts";
import { placeState, trackingFor } from "./directory.ts";
import type { Db, JurisdictionClassification, MeetingStatus } from "./index.ts";

/** Most places named; the finder lists the rest. */
const placeLimit = 6;
const upcomingLimit = 4;
const recentLimit = 3;

/** A meeting with the body and place holding it. */
export interface NearbyMeeting {
  id: string;
  title: string;
  status: MeetingStatus;
  /** UTC ISO 8601. */
  startAt: string;
  timeZone: string;
  body: string;
  place: string;
}

/** Tracked places and their meetings around a city or state. */
export interface Nearby {
  /**
   * `local` when a place in the city or its county is tracked, and only those
   * are listed; otherwise `state`, listing the whole state's.
   */
  scope: "local" | "state";
  /**
   * Whether the directory could place the city in a county. When it can't, an
   * empty county isn't known to be empty, so say nothing about coverage there.
   */
  cityFound: boolean;
  /** Tracked places in scope, however many are listed. */
  total: number;
  places: { id: string; name: string; kind: JurisdictionClassification }[];
  /** Soonest first. */
  upcoming: NearbyMeeting[];
  /** Latest first, without cancelled ones. */
  recent: NearbyMeeting[];
}

interface CityListing {
  jurisdictionId: string | null;
  countyArea: string | null;
  countyFips: string | null;
}

/**
 * Finds a city or town in the national directory by name. Unincorporated
 * communities have no government to list, but many share their county's name,
 * such as Clackamas, Oregon, so a county is the last resort.
 * @param db The database.
 * @param state Lowercase postal code.
 * @param city Its everyday name, such as `Happy Valley`.
 * @returns Its listing, or its namesake county's, if any.
 */
async function cityListing(
  db: Db,
  state: string,
  city: string,
): Promise<CityListing | undefined> {
  const words = directoryWords(city);
  if (!words) return undefined;
  const { rows } = await sql<CityListing>`
    SELECT jurisdiction_id AS jurisdictionId, county_area AS countyArea,
      county_fips AS countyFips
    FROM jurisdiction_directory
    WHERE id IN (SELECT rowid FROM directory_search WHERE directory_search MATCH ${`"${words}"`})
      AND state = ${state} AND kind IN ('city', 'township', 'county') AND retired = 0
      AND words IN (${words}, ${`${words} township`})
    ORDER BY kind = 'county', kind, active DESC, census_id LIMIT 1`.execute(db);
  return rows[0];
}

/**
 * Meetings of some places' bodies on one side of a moment. A joint meeting is
 * listed once, under the first of its bodies in those places.
 * @param db The database.
 * @param places Jurisdiction IDs.
 * @param side Upcoming or recent.
 * @param now The dividing moment, UTC ISO 8601.
 * @returns The nearest in time, first.
 */
async function meetingsIn(
  db: Db,
  places: string[],
  side: "upcoming" | "recent",
  now: string,
): Promise<NearbyMeeting[]> {
  const when =
    side === "upcoming"
      ? sql`m.start_at >= ${now} ORDER BY m.start_at, m.id LIMIT ${upcomingLimit}`
      : sql`m.start_at < ${now} AND m.status <> 'cancelled'
          ORDER BY m.start_at DESC, m.id LIMIT ${recentLimit}`;
  // One JSON parameter, since D1 allows only 100 per query.
  const held = sql`FROM meeting_body mb JOIN body b ON b.id = mb.body_id
    WHERE mb.meeting_id = m.id
      AND b.jurisdiction_id IN (SELECT value FROM json_each(${JSON.stringify(places)}))`;
  const { rows } = await sql<NearbyMeeting>`
    WITH picked AS (
      SELECT m.id, m.title, m.status, m.start_at, m.time_zone,
        (SELECT b.id ${held} ORDER BY mb.position LIMIT 1) AS body_id
      FROM meeting m WHERE EXISTS (SELECT 1 ${held}) AND ${when}
    )
    SELECT p.id, p.title, p.status, p.start_at AS startAt,
      p.time_zone AS timeZone, b.name AS body, j.name AS place
    FROM picked p JOIN body b ON b.id = p.body_id
    JOIN jurisdiction j ON j.id = b.jurisdiction_id
    ORDER BY p.start_at ${side === "upcoming" ? sql`` : sql`DESC`}, p.id`.execute(
    db,
  );
  return rows;
}

interface TrackedPlace {
  id: string;
  name: string;
  kind: JurisdictionClassification;
  divisionId: string;
  countyFips: string | null;
}

/**
 * Every place in a state with an enabled source.
 * @param db The database.
 * @param state Lowercase postal code.
 * @returns The places, by name.
 */
async function trackedIn(db: Db, state: string): Promise<TrackedPlace[]> {
  const { rows } = await sql<TrackedPlace>`
    SELECT j.id, j.name, j.classification AS kind, j.division_id AS divisionId,
      d.county_fips AS countyFips
    FROM jurisdiction j LEFT JOIN jurisdiction_directory d
      ON d.jurisdiction_id = j.id AND d.retired = 0
    WHERE ${placeState} = ${state} AND ${trackingFor("j.id")} = 1
    ORDER BY j.name COLLATE NOCASE, j.id`.execute(db);
  return rows;
}

/**
 * The tracked places in a city's county, the city itself first. Places
 * without a Census listing are placed by their division instead.
 * @param tracked The state's tracked places.
 * @param city The city's listing.
 * @param state Lowercase postal code.
 * @returns Those nearby, none when the county has none.
 */
function around(
  tracked: TrackedPlace[],
  city: CityListing,
  state: string,
): TrackedPlace[] {
  const county = city.countyArea
    ? `/state:${state}/county:${city.countyArea.toLowerCase().replaceAll(" ", "_")}/`
    : null;
  const isCity = (p: TrackedPlace) => p.id === city.jurisdictionId;
  return tracked
    .filter(
      (p) =>
        isCity(p) ||
        (p.countyFips
          ? p.countyFips === city.countyFips
          : county !== null && `${p.divisionId}/`.includes(county)),
    )
    .toSorted((a, b) => Number(isCity(b)) - Number(isCity(a)));
}

/**
 * Places tracked around a visitor, with their next and latest meetings. A
 * city's surroundings are its county: the directory has no coordinates.
 * @param db The database.
 * @param near Where they are.
 * @param near.state Lowercase postal code.
 * @param near.city City or town name, if known.
 * @param now The current time, UTC ISO 8601.
 * @returns What's tracked in the city's county, or else in the state.
 */
export async function findNearby(
  db: Db,
  near: { state: string; city: string | null },
  now = new Date().toISOString(),
): Promise<Nearby> {
  const [tracked, city] = await Promise.all([
    trackedIn(db, near.state),
    near.city ? cityListing(db, near.state, near.city) : undefined,
  ]);
  const local = city ? around(tracked, city, near.state) : [];
  const scope = local.length > 0 ? "local" : "state";
  const cityFound = city !== undefined;
  const found = scope === "local" ? local : tracked;
  const places = found
    .slice(0, placeLimit)
    .map(({ id, name, kind }) => ({ id, name, kind }));
  if (found.length === 0) {
    return { scope, cityFound, total: 0, places, upcoming: [], recent: [] };
  }
  const ids = found.map((p) => p.id);
  const [upcoming, recent] = await Promise.all([
    meetingsIn(db, ids, "upcoming", now),
    meetingsIn(db, ids, "recent", now),
  ]);
  return { scope, cityFound, total: found.length, places, upcoming, recent };
}
