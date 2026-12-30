/**
 * What tells a body's meetings with the same title apart: where they are, or
 * else when they start. Sources write locations every which way, so one is
 * used whole when it's a short, plain name, and not at all otherwise.
 */
import { sql } from "kysely";

import { localDate } from "./local-dates.ts";

/** What stands between a title and its label. */
export const labelSeparator = " · ";

const maxLocationLength = 60;

/** Anything that makes a location more than a place's name. */
const notAName = [
  // Links and email addresses.
  /:\/\/|www\.|@/iu,
  // Phone and webinar numbers, ZIP codes and most street numbers.
  /\d{3}/u,
  /\d\s+(?:[news]{1,2}\.?\s+)?[\w.' -]*\b(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|hwy|highway|pl|place|ct|court)\b/iu,
  // Notices, and meetings that aren't held in a place.
  /\b(?:cancel\w*|postponed|rescheduled|virtual\w*|online|remote\w*|electronic\w*|zoom|webex|webinar|microsoft teams|livestream\w*|tbd|tba|to be (?:determined|announced)|meetings?|registration|password)\b/iu,
  /[\r\n]/u,
];

/** Another meeting with the same title, held by the same body around then. */
interface SameTitleMeeting {
  /** UTC ISO 8601. */
  startAt: string;
  location: string | null;
}

/** What's needed to label a meeting. */
export interface LabeledMeeting {
  /** UTC ISO 8601. */
  startAt: string;
  /** Whether only its date is known, as stored or as a boolean. */
  startTimeUnknown: boolean | number;
  timeZone: string;
  location: string | null;
  /** From {@link sameTitleMeetings}. */
  sameTitle: string;
}

/**
 * A location that can stand beside a title.
 * @param location The source's own words.
 * @returns Such as "Licton Springs K-8 School", or `null` for addresses,
 *   links, notices and anything long.
 */
function placeName(location: string | null): string | null {
  const name = location?.trim() ?? "";
  return /^\p{L}/u.test(name) &&
    name.length <= maxLocationLength &&
    !notAName.some((pattern) => pattern.test(name))
    ? name
    : null;
}

/**
 * When a meeting starts, on its own clock.
 * @param meeting The meeting.
 * @returns Such as "9:30 AM".
 */
function startTime(meeting: LabeledMeeting): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: meeting.timeZone,
    hour: "numeric",
    minute: "2-digit",
  })
    .format(new Date(meeting.startAt))
    .replaceAll("\u202F", " ");
}

/**
 * What to add to a meeting's title so it isn't mistaken for another. Its
 * location, when others were somewhere else and none were there; or its start
 * time, when another was on the same day at another time.
 * @param meeting The meeting.
 * @returns The label, or `null` when it needs none.
 */
export function meetingLabel(meeting: LabeledMeeting): string | null {
  const others = JSON.parse(meeting.sameTitle) as SameTitleMeeting[];
  if (others.length === 0) return null;
  const place = placeName(meeting.location);
  const elsewhere = others
    .map((other) => placeName(other.location)?.toLowerCase())
    .filter((name) => name !== undefined);
  if (
    place &&
    elsewhere.length > 0 &&
    !elsewhere.includes(place.toLowerCase())
  ) {
    return place;
  }
  const day = localDate(meeting.startAt, meeting.timeZone);
  const start = Date.parse(meeting.startAt);
  const sameDay = others.some(
    (other) =>
      Date.parse(other.startAt) !== start &&
      localDate(other.startAt, meeting.timeZone) === day,
  );
  return sameDay && !meeting.startTimeUnknown ? startTime(meeting) : null;
}

/**
 * The other meetings with the same title that a body of this one held within
 * two weeks of it. The calling query must alias the meeting table as `m`.
 * @returns A correlated subquery for the `sameTitle` column, a JSON array.
 */
export function sameTitleMeetings() {
  return sql<string>`(
    SELECT json_group_array(json_object('startAt', o.start_at, 'location', o.location))
    FROM meeting AS o
    WHERE o.start_at BETWEEN strftime('%Y-%m-%dT%H:%M:%fZ', m.start_at, '-14 days')
        AND strftime('%Y-%m-%dT%H:%M:%fZ', m.start_at, '+14 days')
      AND o.title = m.title AND o.id <> m.id
      AND EXISTS (
        SELECT 1 FROM meeting_body AS omb
        INNER JOIN meeting_body AS own ON own.body_id = omb.body_id
        WHERE omb.meeting_id = o.id AND own.meeting_id = m.id
      )
  )`;
}
