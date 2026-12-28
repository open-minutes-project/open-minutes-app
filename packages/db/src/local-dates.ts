/**
 * Local calendar dates to UTC instants, for filtering meetings stored in UTC
 * by the date people saw on the agenda.
 */

/** UTC bounds, `[start, end)`, of a local date range in one time zone. */
export interface ZonedRange {
  timeZone: string;
  start: string | undefined;
  end: string | undefined;
}

/**
 * Turns a local date range into UTC bounds for each time zone, so that an
 * evening meeting counts on its local date.
 * @param timeZones The IANA time zones meetings are in.
 * @param from First local date, `YYYY-MM-DD`.
 * @param to Last local date, `YYYY-MM-DD`.
 * @returns One range per time zone.
 */
export function zonedRanges(
  timeZones: string[],
  from: string | undefined,
  to: string | undefined,
): ZonedRange[] {
  return timeZones.map((timeZone) => ({
    timeZone,
    start: from ? startOfLocalDay(from, timeZone) : undefined,
    end: to ? startOfLocalDay(nextDay(to), timeZone) : undefined,
  }));
}

/**
 * The day after a date.
 * @param date `YYYY-MM-DD`.
 * @returns `YYYY-MM-DD`.
 */
function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * When a local date starts, in UTC.
 * @param date `YYYY-MM-DD`.
 * @param timeZone IANA time zone.
 * @returns UTC ISO 8601, such as `2026-12-03T08:00:00.000Z`.
 */
export function startOfLocalDay(date: string, timeZone: string): string {
  const midnightUtc = Date.parse(`${date}T00:00:00Z`);
  const guess = midnightUtc - offset(midnightUtc, timeZone);
  // Correct once, for when the offset differs across a DST change.
  return new Date(midnightUtc - offset(guess, timeZone)).toISOString();
}

/**
 * Turns wall-clock date and time values in a time zone into a UTC instant.
 * @param date Local date, `YYYY-MM-DD`.
 * @param time Local time, `HH:mm`.
 * @param timeZone IANA time zone the values are written in.
 * @returns UTC ISO 8601, such as `2026-12-03T18:00:00.000Z`.
 */
export function zonedDateTimeToUtc(
  date: string,
  time: string,
  timeZone: string,
): string {
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(wall)) throw new RangeError("Invalid date or time");
  const guess = wall - offset(wall, timeZone);
  // Correct once, for when the offset differs across a DST change.
  return new Date(wall - offset(guess, timeZone)).toISOString();
}

/**
 * How far a time zone's wall clock is ahead of UTC at an instant.
 * @param instant Milliseconds since the epoch.
 * @param timeZone IANA time zone.
 * @returns Milliseconds; negative west of Greenwich.
 */
function offset(instant: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, Number(p.value)]),
  );
  const wall = Date.UTC(
    parts.year!,
    parts.month! - 1,
    parts.day!,
    parts.hour!,
    parts.minute!,
    parts.second!,
  );
  return wall - Math.floor(instant / 1000) * 1000;
}

/**
 * The calendar date of a moment in a time zone.
 * @param instant UTC ISO 8601, such as a meeting's `start_at`.
 * @param timeZone IANA time zone, such as `America/Los_Angeles`.
 * @returns The local date as `YYYY-MM-DD`.
 */
export function localDate(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant));
}
