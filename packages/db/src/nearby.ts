/** What's tracked around a visitor's city, ZIP code or state, for the home page. */
import { sql, type RawBuilder } from "kysely";

import { directoryWords } from "./directory-text.ts";
import { placeState, trackingFor } from "./directory.ts";
import type { Db, JurisdictionClassification, MeetingStatus } from "./index.ts";
import { sameTitleMeetings } from "./meeting-label.ts";
import { withDisplayTitle } from "./meeting-title.ts";
import {
  directoryCountyArea,
  findZipCounty,
  type ZipCounty,
} from "./zip-county.ts";

/** Most places named; the finder lists the rest. */
const placeLimit = 6;
const upcomingLimit = 4;
const recentLimit = 3;

/** A meeting with the body and place holding it. */
export interface NearbyMeeting {
  id: string;
  title: string;
  /** The title to show; see `meetingDisplayTitle`. */
  displayTitle: string;
  status: MeetingStatus;
  /** UTC ISO 8601. */
  startAt: string;
  /** Whether only its date is known; `startAt` is then local midnight. */
  startTimeUnknown: boolean;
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
  /** The state searched: the county's, when a ZIP code placed it. */
  state: string;
  /** The county the ZIP code is in; `null` without one we know. */
  county: ZipCounty | null;
  /**
   * Whether the city or ZIP could be placed in a county. When it can't, an
   * empty county isn't known to be empty, so say nothing about coverage there.
   */
  cityFound: boolean;
  /** Tracked places in scope, however many are listed. */
  total: number;
  places: { id: string; name: string; kind: JurisdictionClassification }[];
  /** Soonest first, without cancelled ones. */
  upcoming: NearbyMeeting[];
  /** Latest first, without cancelled ones. */
  recent: NearbyMeeting[];
}

/** Where a visitor is, as well as it's known. */
export interface NearbyQuery {
  /** Lowercase postal code. */
  state: string;
  /** City or town name. */
  city: string | null;
  /** Five digits. It decides the county, and the state too. */
  zip?: string | null;
  /** The code of a county in `state` to show instead of the ZIP's largest. */
  county?: string | null;
}

interface CityListing {
  kind: JurisdictionClassification;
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
    SELECT kind, jurisdiction_id AS jurisdictionId, county_area AS countyArea,
      county_fips AS countyFips
    FROM jurisdiction_directory
    WHERE id IN (SELECT rowid FROM directory_search WHERE directory_search MATCH ${`"${words}"`})
      AND state = ${state} AND kind IN ('city', 'township', 'county') AND retired = 0
      AND words IN (${words}, ${`${words} township`})
    ORDER BY kind = 'county', kind, active DESC, census_id LIMIT 1`.execute(db);
  return rows[0];
}

/**
 * Places a visitor in a county: by ZIP code if it's listed, or else by city.
 * @param db The database.
 * @param near Where they are.
 * @returns The ZIP's county, if that placed them, and the listing to look around.
 */
async function locate(
  db: Db,
  near: NearbyQuery,
): Promise<{ county: ZipCounty | null; listing: CityListing | undefined }> {
  const picked = near.county ? { state: near.state, fips: near.county } : null;
  const [county, city] = await Promise.all([
    near.zip ? findZipCounty(db, near.zip, picked) : undefined,
    near.city ? cityListing(db, near.state, near.city) : undefined,
  ]);
  if (!county) return { county: null, listing: city };
  return {
    county,
    listing: {
      kind: "county",
      // The city still comes first, but not a county that only shares its name.
      jurisdictionId:
        city && city.kind !== "county" ? city.jurisdictionId : null,
      countyArea: await directoryCountyArea(db, county),
      countyFips: county.fips,
    },
  };
}

/**
 * Meetings of some bodies on one side of a moment. A joint meeting is listed
 * once, under the first of those bodies.
 * @param db The database.
 * @param chosen Picks the bodies: a condition on the body table, as `b`.
 * @param side Upcoming or recent, and how many at most.
 * @param side.upcoming Whether to look ahead.
 * @param side.limit Most to list.
 * @param now The dividing moment, UTC ISO 8601.
 * @returns The nearest in time, first.
 */
export async function meetingsWhere(
  db: Db,
  chosen: RawBuilder<unknown>,
  { upcoming, limit }: { upcoming: boolean; limit: number },
  now: string,
): Promise<NearbyMeeting[]> {
  const when = upcoming
    ? sql`m.start_at >= ${now} AND m.status <> 'cancelled'
          ORDER BY m.start_at, m.id LIMIT ${limit}`
    : sql`m.start_at < ${now} AND m.status <> 'cancelled'
          ORDER BY m.start_at DESC, m.id LIMIT ${limit}`;
  const held = sql`FROM meeting_body mb JOIN body b ON b.id = mb.body_id
    WHERE mb.meeting_id = m.id AND ${chosen}`;
  const { rows } = await sql<
    Omit<NearbyMeeting, "displayTitle" | "startTimeUnknown"> & {
      startTimeUnknown: number;
      conveningBody: string | null;
      location: string | null;
      sameTitle: string;
    }
  >`
    WITH picked AS (
      SELECT m.id, m.title, m.status, m.start_at,
        m.start_time_unknown, m.time_zone, m.location,
        ${sameTitleMeetings()} AS same_title,
        (SELECT b.id ${held} ORDER BY mb.position LIMIT 1) AS body_id
      FROM meeting m WHERE EXISTS (SELECT 1 ${held}) AND ${when}
    )
    SELECT p.id, p.title, p.status, p.start_at AS startAt,
      p.start_time_unknown AS startTimeUnknown,
      p.time_zone AS timeZone, p.location,
      p.same_title AS sameTitle, b.name AS body, j.name AS place, b.name AS conveningBody
    FROM picked p JOIN body b ON b.id = p.body_id
    JOIN jurisdiction j ON j.id = b.jurisdiction_id
    ORDER BY p.start_at ${upcoming ? sql`` : sql`DESC`}, p.id`.execute(db);
  return rows.map((row) => withDisplayTitle(row));
}

/**
 * Meetings of some places' bodies on one side of a moment.
 * @param db The database.
 * @param places Jurisdiction IDs.
 * @param side Upcoming or recent, and how many at most.
 * @param side.upcoming Whether to look ahead.
 * @param side.limit Most to list.
 * @param now The dividing moment, UTC ISO 8601.
 * @returns The nearest in time, first.
 */
export async function meetingsIn(
  db: Db,
  places: string[],
  side: { upcoming: boolean; limit: number },
  now: string,
): Promise<NearbyMeeting[]> {
  // One JSON parameter, since D1 allows only 100 per query.
  const chosen = sql`b.jurisdiction_id IN (SELECT value FROM json_each(${JSON.stringify(places)}))`;
  return await meetingsWhere(db, chosen, side, now);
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
 * @param now The current time, UTC ISO 8601.
 * @returns What's tracked in their county, or else in the state.
 */
export async function findNearby(
  db: Db,
  near: NearbyQuery,
  now = new Date().toISOString(),
): Promise<Nearby> {
  const { county, listing } = await locate(db, near);
  const state = county?.state ?? near.state;
  const tracked = await trackedIn(db, state);
  const local = listing ? around(tracked, listing, state) : [];
  const scope = local.length > 0 ? "local" : "state";
  const place = {
    scope,
    state,
    county,
    cityFound: listing !== undefined,
  } as const;
  const found = scope === "local" ? local : tracked;
  const places = found
    .slice(0, placeLimit)
    .map(({ id, name, kind }) => ({ id, name, kind }));
  if (found.length === 0) {
    return { ...place, total: 0, places, upcoming: [], recent: [] };
  }
  const ids = found.map((p) => p.id);
  const [upcoming, recent] = await Promise.all([
    meetingsIn(db, ids, { upcoming: true, limit: upcomingLimit }, now),
    meetingsIn(db, ids, { upcoming: false, limit: recentLimit }, now),
  ]);
  return { ...place, total: found.length, places, upcoming, recent };
}
