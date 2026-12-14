/** Reading and validating the admin meeting edit form. */
import {
  asFormRecord,
  formString,
  isValidIanaTimeZone,
  isValidPartialDate,
  isValidWebUrl,
  type EditErrors,
} from "./edit-utils.ts";
import { zonedDateTimeToUtc } from "./local-dates.ts";
import {
  MEETING_STATUSES,
  type AdminMeetingChanges,
  type AdminMeetingValues,
} from "./meeting-edits.ts";
import type { MeetingStatus } from "./schema-meetings.ts";

/**
 * Whether a string is a real local calendar date in `YYYY-MM-DD` form.
 * @param value The candidate date.
 * @returns `true` for a real full date.
 */
function isLocalDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/u.test(value) && isValidPartialDate(value);
}

/**
 * Whether a string is a local wall-clock time in `HH:mm` form.
 * @param value The candidate time.
 * @returns `true` for a 24-hour time.
 */
function isLocalTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value);
}

/**
 * Converts a wall-clock date and time in a zone to a stored UTC instant.
 * @param date Local date.
 * @param time Local time.
 * @param timeZone The IANA zone to interpret them in.
 * @returns The UTC instant, or undefined when the values are invalid.
 */
function convertWallClock(
  date: string,
  time: string,
  timeZone: string,
): string | undefined {
  try {
    return zonedDateTimeToUtc(date, time, timeZone).replace(".000Z", "Z");
  } catch {
    return undefined;
  }
}

/**
 * Reads the meeting's text, coded and boolean fields from a form.
 * @param form The submitted form.
 * @param errors Errors to add to.
 * @returns The normalized values.
 */
function readMeetingDetails(
  form: Record<string, unknown>,
  errors: EditErrors,
): Omit<AdminMeetingValues, "start_at" | "end_at"> {
  const title = formString(form, "title");
  if (!title) errors.title = "Enter the meeting's title";
  else if (title.length > 300) errors.title = "Shorten the title";
  const status = formString(form, "status");
  if (!MEETING_STATUSES.includes(status as MeetingStatus)) {
    errors.status = "Choose a valid status";
  }
  const timeZone = formString(form, "timeZone");
  if (!timeZone || !isValidIanaTimeZone(timeZone)) {
    errors.timeZone = "Choose a valid time zone";
  }
  const location = formString(form, "location");
  if (location.length > 500) errors.location = "Shorten the location";
  const url = formString(form, "url");
  if (url && !isValidWebUrl(url)) {
    errors.url =
      "Enter a complete web address starting with http:// or https://";
  }
  const closed = form.closed;
  if (typeof closed !== "boolean") {
    errors.closed = "Choose whether the meeting is closed to the public";
  }
  return {
    title,
    status: status as MeetingStatus,
    time_zone: timeZone,
    location: location || null,
    closed: closed as boolean,
    url: url || null,
  };
}

/**
 * Reads start and end wall-clock inputs and resolves them in the submitted
 * time zone, including when the zone changes in the same save.
 * @param form The submitted form.
 * @param errors Errors to add to.
 * @returns The UTC start and optional end instants.
 */
function readMeetingWhen(
  form: Record<string, unknown>,
  errors: EditErrors,
): { startAt: string | undefined; endAt: string | null } {
  const date = formString(form, "date");
  const time = formString(form, "time");
  const endDate = formString(form, "endDate");
  const endTime = formString(form, "endTime");
  if (!isLocalDate(date)) errors.date = "Enter the date";
  if (!isLocalTime(time)) errors.time = "Enter the time, such as 18:30";
  if (Boolean(endDate) !== Boolean(endTime)) {
    if (!endDate) errors.endDate = "Enter the end date, or leave both empty";
    if (!endTime) errors.endTime = "Enter the end time, or leave both empty";
  } else if (endDate) {
    if (!isLocalDate(endDate)) errors.endDate = "Enter the end date";
    if (!isLocalTime(endTime)) {
      errors.endTime = "Enter the time, such as 18:30";
    }
  }
  const timeZone = formString(form, "timeZone");
  const zoneOk = isValidIanaTimeZone(timeZone);
  let startAt: string | undefined;
  if (!errors.date && !errors.time && zoneOk) {
    startAt = convertWallClock(date, time, timeZone);
    if (!startAt) errors.date = "Enter a real date and time";
  }
  let endAt: string | null = null;
  const endReady =
    Boolean(endDate && endTime) && !errors.endDate && !errors.endTime;
  if (endReady && zoneOk) {
    const instant = convertWallClock(endDate, endTime, timeZone);
    if (instant) endAt = instant;
    else errors.endDate = "Enter a real end date and time";
  }
  if (startAt && endAt && Date.parse(endAt) < Date.parse(startAt)) {
    errors.endTime = "The end time must not be before the start time";
  }
  return { startAt, endAt };
}

/**
 * Reads and checks the admin meeting form. Start and end wall-clock values are
 * interpreted in the time zone chosen in the same submission.
 * @param input The posted form values.
 * @returns Normalized changes, or field-specific errors.
 */
export function normalizeAdminMeetingInput(
  input: unknown,
):
  | { ok: true; changes: Required<AdminMeetingChanges> }
  | { ok: false; errors: EditErrors } {
  const form = asFormRecord(input);
  const errors: EditErrors = {};
  const details = readMeetingDetails(form, errors);
  const when = readMeetingWhen(form, errors);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    changes: {
      ...details,
      start_at: when.startAt!,
      end_at: when.endAt,
    },
  };
}
