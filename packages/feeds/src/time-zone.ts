/**
 * Local times and `VTIMEZONE` definitions from the runtime's IANA time zone
 * data, so calendar feeds can give meetings in their own time zone.
 */

const offsetFormats = new Map<string, Intl.DateTimeFormat>();
const localFormats = new Map<string, Intl.DateTimeFormat>();

const minute = 60_000;
const day = 24 * 60 * minute;

/**
 * A time zone's offset from UTC at a moment.
 * @param instant Milliseconds since the epoch.
 * @param timeZone IANA time zone, such as `America/Los_Angeles`.
 * @returns Minutes east of UTC, such as -480 for Pacific standard time.
 */
export function utcOffset(instant: number, timeZone: string): number {
  let format = offsetFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "longOffset",
    });
    offsetFormats.set(timeZone, format);
  }
  const name =
    format.formatToParts(instant).find((p) => p.type === "timeZoneName")
      ?.value ?? "GMT";
  const match = /^GMT([+-])(\d{2}):(\d{2})/u.exec(name);
  if (!match) return 0;
  const [, sign, hours, minutes] = match;
  return (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
}

/**
 * A moment as iCalendar local time in a time zone.
 * @param instant Milliseconds since the epoch, or UTC ISO 8601.
 * @param timeZone IANA time zone.
 * @returns Such as `20261203T100000`.
 */
export function localDateTime(
  instant: number | string,
  timeZone: string,
): string {
  let format = localFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    localFormats.set(timeZone, format);
  }
  const parts = Object.fromEntries(
    format.formatToParts(new Date(instant)).map((p) => [p.type, p.value]),
  );
  return `${parts.year}${parts.month}${parts.day}T${parts.hour}${parts.minute}${parts.second}`;
}

/**
 * A moment as iCalendar UTC time.
 * @param instant Milliseconds since the epoch, or UTC ISO 8601.
 * @returns Such as `20261203T180000Z`.
 */
export function utcDateTime(instant: number | string): string {
  return `${localDateTime(instant, "UTC")}Z`;
}

interface Transition {
  /** First moment with the new offset, milliseconds since the epoch. */
  at: number;
  from: number;
  to: number;
}

/**
 * Finds the moment an offset changes between two moments a day or less
 * apart, to the minute.
 * @param before A moment with the old offset.
 * @param after A moment with the new offset.
 * @param timeZone IANA time zone.
 * @returns The first minute with the new offset.
 */
function findChange(before: number, after: number, timeZone: string): number {
  const from = utcOffset(before, timeZone);
  let low = before;
  let high = after;
  while (high - low > minute) {
    const mid = low + Math.floor((high - low) / 2 / minute) * minute;
    if (utcOffset(mid, timeZone) === from) low = mid;
    else high = mid;
  }
  return high;
}

/**
 * Every offset change in a time zone from the start of one year to the end of
 * another.
 * @param timeZone IANA time zone.
 * @param fromYear First year, such as 2025.
 * @param toYear Last year.
 * @returns Changes in order.
 */
export function offsetTransitions(
  timeZone: string,
  fromYear: number,
  toYear: number,
): Transition[] {
  const transitions: Transition[] = [];
  const end = Date.UTC(toYear + 1, 0, 1);
  let previous = Date.UTC(fromYear, 0, 1);
  let previousOffset = utcOffset(previous, timeZone);
  for (let t = previous + day; t <= end; t += day) {
    const offset = utcOffset(t, timeZone);
    if (offset !== previousOffset) {
      const at = findChange(previous, t, timeZone);
      transitions.push({ at, from: previousOffset, to: offset });
    }
    previous = t;
    previousOffset = offset;
  }
  return transitions;
}

/**
 * Formats an offset for `TZOFFSETFROM` and `TZOFFSETTO`.
 * @param minutes Minutes east of UTC.
 * @returns Such as `-0800`.
 */
function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `${sign}${hh}${mm}`;
}

/**
 * A `VTIMEZONE` component covering the given years, with one observance per
 * offset change, as RFC 5545 requires for each `TZID` a calendar uses.
 * @param timeZone IANA time zone.
 * @param fromYear First year a meeting falls in.
 * @param toYear Last year a meeting falls in.
 * @returns Content lines, unfolded.
 */
export function vtimezone(
  timeZone: string,
  fromYear: number,
  toYear: number,
): string[] {
  const transitions = offsetTransitions(timeZone, fromYear, toYear);
  const lines = ["BEGIN:VTIMEZONE", `TZID:${timeZone}`];
  if (transitions.length === 0) {
    const offset = formatOffset(utcOffset(Date.UTC(fromYear, 0, 1), timeZone));
    lines.push(
      "BEGIN:STANDARD",
      "DTSTART:19700101T000000",
      `TZOFFSETFROM:${offset}`,
      `TZOFFSETTO:${offset}`,
      "END:STANDARD",
    );
  }
  for (const { at, from, to } of transitions) {
    const kind = to > from ? "DAYLIGHT" : "STANDARD";
    lines.push(
      `BEGIN:${kind}`,
      // Local time just before the change, in the old offset.
      `DTSTART:${localDateTime(at + from * minute, "UTC")}`,
      `TZOFFSETFROM:${formatOffset(from)}`,
      `TZOFFSETTO:${formatOffset(to)}`,
      `END:${kind}`,
    );
  }
  lines.push("END:VTIMEZONE");
  return lines;
}

/**
 * A moment as people read it, in a time zone.
 * @param instant UTC ISO 8601.
 * @param timeZone IANA time zone.
 * @param timeUnknown Whether only the date is known.
 * @returns Such as `"Thursday, December 3, 2026 at 10:00 AM PST"`, or without
 *   the time when it's unknown.
 */
export function readableDateTime(
  instant: string,
  timeZone: string,
  timeUnknown = false,
): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    ...(timeUnknown
      ? {}
      : { hour: "numeric", minute: "2-digit", timeZoneName: "short" }),
  })
    .format(new Date(instant))
    .replaceAll(" ", " ");
}
