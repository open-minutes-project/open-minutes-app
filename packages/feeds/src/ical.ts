/**
 * iCalendar (RFC 5545) feed of a body's meetings.
 */
import { bodyInPlace, meetingFullName, type FeedMeeting } from "@pma/db";

import {
  localDateTime,
  readableDateTime,
  utcDateTime,
  vtimezone,
} from "./time-zone.ts";

export interface CalendarOptions {
  /** Calendar name, such as `"Board of County Commissioners meetings"`. */
  name: string;
  /** A line about the calendar. */
  description: string;
  /** Host for event UIDs, such as `meetings.example.org`. */
  host: string;
  /** Absolute URL of a meeting's page. */
  meetingUrl: (
    meeting: Pick<FeedMeeting, "id" | "title" | "startAt" | "timeZone">,
  ) => string;
  /** UTC ISO 8601 for `DTSTAMP`; defaults to now. */
  now?: string;
}

/**
 * Escapes a TEXT value (RFC 5545 section 3.3.11).
 * @param value Plain text.
 * @returns The escaped value.
 */
export function escapeText(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replaceAll(/\r\n|\r|\n/gu, "\\n");
}

const encoder = new TextEncoder();

/**
 * Folds a content line to 75 octets, never splitting a character
 * (RFC 5545 section 3.1).
 * @param line One unfolded content line.
 * @returns The line with CRLF and a space before each continuation.
 */
export function foldLine(line: string): string {
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    // Continuations start with a space, which counts toward the 75.
    const limit = out.length === 0 ? 75 : 74;
    if (size + bytes > limit) {
      out.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += bytes;
  }
  out.push(current);
  return out.join("\r\n ");
}

/**
 * The summary shown in calendars, flagging cancellations. It names the place,
 * since people keep several calendars together.
 * @param meeting The meeting.
 * @returns Such as `"Cancelled: City Council, City of Portland"`.
 */
function summary(meeting: FeedMeeting): string {
  const name = meetingFullName(meeting.displayTitle, meeting.bodies[0]);
  if (meeting.status === "cancelled") return `Cancelled: ${name}`;
  if (meeting.status === "rescheduled") return `Rescheduled: ${name}`;
  return name;
}

/**
 * The event description: bodies, changes and the meeting page.
 * @param meeting The meeting.
 * @param options Calendar options, for links.
 * @returns Plain text.
 */
function description(meeting: FeedMeeting, options: CalendarOptions): string {
  const lines = [meeting.bodies.map((b) => bodyInPlace(b)).join("; ")];
  if (meeting.startTimeUnknown) lines.push("No start time was published.");
  if (meeting.closed) lines.push("Executive session, closed to the public.");
  if (meeting.status === "cancelled") lines.push("This meeting was cancelled.");
  if (meeting.status === "rescheduled") {
    const to = meeting.rescheduledTo;
    lines.push(
      to
        ? `This meeting was rescheduled to ${readableDateTime(to.startAt, meeting.timeZone, to.startTimeUnknown)}: ${options.meetingUrl({ ...to, timeZone: meeting.timeZone })}`
        : "This meeting was rescheduled; the new date isn't known yet.",
    );
  }
  lines.push(`Agenda and records: ${options.meetingUrl(meeting)}`);
  return lines.join("\n");
}

/**
 * When an event is: an all-day one when only the date is known.
 * @param meeting The meeting.
 * @returns `DTSTART`, and `DTEND` if it's known.
 */
function when(meeting: FeedMeeting): string[] {
  const { startAt, endAt, timeZone: tz } = meeting;
  const start = localDateTime(startAt, tz);
  if (meeting.startTimeUnknown) {
    return [`DTSTART;VALUE=DATE:${start.slice(0, 8)}`];
  }
  const lines = [`DTSTART;TZID=${tz}:${start}`];
  if (endAt) lines.push(`DTEND;TZID=${tz}:${localDateTime(endAt, tz)}`);
  return lines;
}

/**
 * One `VEVENT`, with times in the meeting's own time zone.
 * @param meeting The meeting.
 * @param options Calendar options.
 * @param stamp `DTSTAMP` value.
 * @returns Content lines, unfolded.
 */
function vevent(
  meeting: FeedMeeting,
  options: CalendarOptions,
  stamp: string,
): string[] {
  const cancelled =
    meeting.status === "cancelled" || meeting.status === "rescheduled";
  const lines = [
    "BEGIN:VEVENT",
    `UID:${meeting.id}@${options.host}`,
    `DTSTAMP:${stamp}`,
    ...when(meeting),
    `SUMMARY:${escapeText(summary(meeting))}`,
    `DESCRIPTION:${escapeText(description(meeting, options))}`,
  ];
  if (meeting.location) lines.push(`LOCATION:${escapeText(meeting.location)}`);
  lines.push(
    `URL:${options.meetingUrl(meeting)}`,
    `STATUS:${cancelled ? "CANCELLED" : "CONFIRMED"}`,
    "TRANSP:TRANSPARENT",
    `CREATED:${utcDateTime(meeting.createdAt)}`,
    `LAST-MODIFIED:${utcDateTime(meeting.updatedAt)}`,
    "END:VEVENT",
  );
  return lines;
}

/**
 * Builds an iCalendar feed. Each meeting is an event in its own time zone,
 * with a `VTIMEZONE` for every zone used. Cancelled and rescheduled meetings
 * stay in the feed with `STATUS:CANCELLED`, so subscribed calendars update
 * rather than silently drop them.
 * @param meetings Meetings to include.
 * @param options Calendar name, links and timestamp.
 * @returns The calendar, with CRLF line endings.
 */
export function buildCalendar(
  meetings: FeedMeeting[],
  options: CalendarOptions,
): string {
  const stamp = utcDateTime(options.now ?? new Date().toISOString());
  const zones = new Map<string, number[]>();
  for (const m of meetings) {
    const year = new Date(m.startAt).getUTCFullYear();
    const [from = year, to = year] = zones.get(m.timeZone) ?? [];
    zones.set(m.timeZone, [Math.min(from, year), Math.max(to, year)]);
  }
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${options.host}//Open Minutes Project//EN`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `NAME:${escapeText(options.name)}`,
    `X-WR-CALNAME:${escapeText(options.name)}`,
    `X-WR-CALDESC:${escapeText(options.description)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];
  for (const [tz, [from = 0, to = 0]] of zones) {
    // A year early, so the first event has an observance before it.
    lines.push(...vtimezone(tz, from - 1, to));
  }
  for (const m of meetings) lines.push(...vevent(m, options, stamp));
  lines.push("END:VCALENDAR");
  return `${lines.map((l) => foldLine(l)).join("\r\n")}\r\n`;
}
