/**
 * Dates and times, written the way the visitor's locale writes them.
 *
 * Every formatter takes the locale from `useLocale()`, which the server picks
 * from the request's Accept-Language header (`pickLocale`, in
 * `shared/utils/locale.ts`) and hands to the browser, so the server's HTML and
 * the browser's render agree. Meeting times stay in the
 * meeting's own time zone; only the wording follows the visitor.
 */

const formats = new Map<string, Intl.DateTimeFormat>();

/**
 * A cached `Intl.DateTimeFormat`, since pages format many dates at once.
 * @param locale BCP 47 locale.
 * @param options Format options.
 * @returns The formatter.
 */
function formatter(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, options);
    formats.set(key, format);
  }
  return format;
}

/** A time of day with its zone. */
const clock: Intl.DateTimeFormatOptions = {
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
};

/**
 * Formats an ISO 8601 date, which may be partial, in the visitor's locale.
 * @param date `"2020-06-30"`, `"2020-06"` or `"2020"`.
 * @param locale From `useLocale()`.
 * @returns Such as `"June 30, 2020"` (en-US) or `"30 June 2020"` (en-GB);
 *   `"June 2020"`; `"2020"`; other input unchanged.
 */
export function formatDate(date: string, locale: string): string {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/u.exec(date);
  if (!match) return date;
  const [, year, month, day] = match;
  if (!month) return year!;
  const at = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day ?? 1)),
  );
  const options: Intl.DateTimeFormatOptions = day
    ? { dateStyle: "long", timeZone: "UTC" }
    : { year: "numeric", month: "long", timeZone: "UTC" };
  return formatter(locale, options).format(at);
}

/**
 * A meeting's local date.
 * @param instant UTC ISO 8601.
 * @param timeZone The meeting's IANA time zone.
 * @param locale From `useLocale()`.
 * @returns Such as `"December 3, 2026"` (en-US).
 */
export function formatMeetingDate(
  instant: string,
  timeZone: string,
  locale: string,
): string {
  return formatter(locale, { dateStyle: "long", timeZone }).format(
    new Date(instant),
  );
}

/**
 * A meeting's local start, with weekday, time and zone.
 * @param instant UTC ISO 8601.
 * @param timeZone The meeting's IANA time zone.
 * @param locale From `useLocale()`.
 * @param timeUnknown Whether only its date is known.
 * @returns Such as `"Thursday, December 3, 2026 at 10:00 AM PST"` (en-US), or
 *   without the time when it's unknown.
 */
export function formatMeetingTime(
  instant: string,
  timeZone: string,
  locale: string,
  timeUnknown = false,
): string {
  return formatter(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(timeUnknown ? {} : clock),
    timeZone,
  }).format(new Date(instant));
}

/**
 * A meeting's local weekday and time, for a page whose title has the date.
 * @param instant UTC ISO 8601.
 * @param timeZone The meeting's IANA time zone.
 * @param locale From `useLocale()`.
 * @param timeUnknown Whether only its date is known.
 * @returns Such as `"Thursday at 10:00 AM PST"` (en-US), or `"Thursday, start
 *   time not published"`.
 */
export function formatMeetingWeekday(
  instant: string,
  timeZone: string,
  locale: string,
  timeUnknown = false,
): string {
  if (timeUnknown)
    return meetingDateParts(instant, timeZone, locale, true).time;
  return formatter(locale, {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone,
  }).format(new Date(instant));
}

/** A meeting's local start in pieces, for a calendar-style date block. */
export interface MeetingDateParts {
  /** Such as `"Dec"`. */
  month: string;
  /** Such as `"3"`. */
  day: string;
  /**
   * Weekday and time, such as `"Thursday, 10:00 AM PST"` or `"Thursday, start
   * time not published"`.
   */
  time: string;
  /** Such as `"2026"`. */
  year: string;
}

/**
 * Splits a meeting's local start, for a date block with its time beside it.
 * @param instant UTC ISO 8601.
 * @param timeZone The meeting's IANA time zone.
 * @param locale From `useLocale()`.
 * @param timeUnknown Whether only its date is known.
 * @returns Each piece, written the locale's way.
 */
export function meetingDateParts(
  instant: string,
  timeZone: string,
  locale: string,
  timeUnknown = false,
): MeetingDateParts {
  const at = new Date(instant);
  const write = (options: Intl.DateTimeFormatOptions) =>
    formatter(locale, { ...options, timeZone }).format(at);
  return {
    month: write({ month: "short" }),
    day: write({ day: "numeric" }),
    time: `${write({ weekday: "long" })}, ${timeUnknown ? "start time not published" : write(clock)}`,
    year: write({ year: "numeric" }),
  };
}

/** Past this far away, a month and day alone could mean another year's. */
const yearNeededMs = 300 * 24 * 60 * 60 * 1000;

/**
 * A meeting's weekday and time beside a date block, which has no year.
 * @param instant UTC ISO 8601.
 * @param timeZone The meeting's IANA time zone.
 * @param locale From `useLocale()`.
 * @param now Milliseconds since the epoch.
 * @param timeUnknown Whether only its date is known.
 * @returns Such as `"Thursday, 10:00 AM PST"`, with the year when it's far off.
 */
export function timeBesideDate(
  instant: string,
  timeZone: string,
  locale: string,
  now: number,
  timeUnknown = false,
): string {
  const { time, year } = meetingDateParts(
    instant,
    timeZone,
    locale,
    timeUnknown,
  );
  return Math.abs(Date.parse(instant) - now) < yearNeededMs
    ? time
    : `${time} (${year})`;
}

/**
 * A meeting's weekday and day, for a list of one month's meetings.
 * @param instant UTC ISO 8601.
 * @param timeZone The meeting's IANA time zone.
 * @param locale From `useLocale()`.
 * @returns Such as `"Thu 17"` (en-US).
 */
export function formatDayInMonth(
  instant: string,
  timeZone: string,
  locale: string,
): string {
  const at = new Date(instant);
  const weekday = formatter(locale, { weekday: "short", timeZone }).format(at);
  const day = formatter(locale, { day: "numeric", timeZone }).format(at);
  return `${weekday} ${day}`;
}

/**
 * A month's short name.
 * @param month 1 for January.
 * @param locale From `useLocale()`.
 * @returns Such as `"Dec"` (en-US).
 */
export function formatMonthShort(month: number, locale: string): string {
  return formatter(locale, { month: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, month - 1, 1)),
  );
}

/**
 * A moment, such as when an import ran: in the body's time zone on public
 * pages, in the operator's (`runtimeConfig.public.adminTimeZone`) in admin.
 * @param instant UTC ISO 8601.
 * @param timeZone IANA time zone to show it in.
 * @param locale From `useLocale()`.
 * @returns Such as `"December 12, 2026 at 1:27 PM PST"` (en-US).
 */
export function formatTimestamp(
  instant: string,
  timeZone: string,
  locale: string,
): string {
  return formatter(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone,
  }).format(new Date(instant));
}

/**
 * An instant's wall-clock date and time in a zone, for date and time inputs.
 * Not for display: inputs take these fixed formats whatever the locale.
 * @param instant UTC ISO 8601.
 * @param timeZone IANA time zone.
 * @returns `{ date: "YYYY-MM-DD", time: "HH:mm" }`.
 */
export function inputDateTime(
  instant: string,
  timeZone: string,
): { date: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/**
 * A moment's time of day, for listing when a schedule runs.
 * @param instant UTC ISO 8601.
 * @param timeZone IANA time zone to show it in.
 * @param locale From `useLocale()`.
 * @returns Such as `"4:00 PM PST"` (en-US).
 */
export function formatClockTime(
  instant: string,
  timeZone: string,
  locale: string,
): string {
  return formatter(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone,
  }).format(new Date(instant));
}
