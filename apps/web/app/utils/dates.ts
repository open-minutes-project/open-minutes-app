/**
 * Dates and times, written the way the visitor's locale writes them.
 *
 * Every formatter takes the locale from `useLocale()`, which the server picks
 * from the request's Accept-Language header and hands to the browser, so the
 * server's HTML and the browser's render agree. Meeting times stay in the
 * meeting's own time zone; only the wording follows the visitor.
 */

/** The locale used when the visitor's languages can't be matched. */
export const fallbackLocale = "en-US";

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

/**
 * Whether a language tag names a locale `Intl` can format dates in.
 * @param tag Such as `"en-GB"`.
 * @returns The canonical supported locale, or `undefined`.
 */
function supported(tag: string): string | undefined {
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([tag])[0];
  } catch {
    return undefined;
  }
}

/**
 * Picks the locale to write dates in from an Accept-Language header (or a
 * single tag, such as `navigator.language`).
 * @param header Such as `"en-GB,en;q=0.9,fr;q=0.8"`.
 * @returns The most preferred supported locale, else {@link fallbackLocale}.
 */
export function pickLocale(header: string | null | undefined): string {
  const ranked = (header ?? "")
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.find((x) => x.trim().startsWith("q="));
      return { tag: tag.trim(), q: q ? Number(q.trim().slice(2)) : 1, index };
    })
    .filter((x) => x.tag && x.tag !== "*" && x.q > 0)
    .toSorted((a, b) => b.q - a.q || a.index - b.index);
  for (const { tag } of ranked) {
    const locale = supported(tag);
    if (locale) return locale;
  }
  return fallbackLocale;
}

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
 * @returns Such as `"Thursday, December 3, 2026 at 10:00 AM PST"` (en-US).
 */
export function formatMeetingTime(
  instant: string,
  timeZone: string,
  locale: string,
): string {
  return formatter(locale, {
    weekday: "long",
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
