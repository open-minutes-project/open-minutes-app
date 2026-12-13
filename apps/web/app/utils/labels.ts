/** Display labels for coded values from the database. */

export const jurisdictionKindLabels: Record<string, string> = {
  state: "State",
  county: "County",
  city: "City or town",
  township: "Township",
  school_district: "School district",
  special_district: "Special district",
  regional: "Regional government",
  tribal: "Tribal nation",
};

export const bodyKindLabels: Record<string, string> = {
  council: "Council",
  board: "Board",
  commission: "Commission",
  committee: "Committee",
  subcommittee: "Subcommittee",
};

export const subjectKindLabels: Record<string, string> = {
  governing_body: "Governing body",
  advisory_body: "Advisory body",
  subcommittee: "Subcommittee",
  acting_body: "Another body's members sit as it",
  declared: "Declared subject by its own rules",
};

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * Formats an ISO 8601 date, which may be partial, the way people write it.
 * @param date `"2020-06-30"`, `"2020-06"` or `"2020"`.
 * @returns `"30 June 2020"`, `"June 2020"` or `"2020"`; other input unchanged.
 */
export function formatDate(date: string): string {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/u.exec(date);
  if (!match) return date;
  const [, year, month, day] = match;
  const monthName = month ? months[Number(month) - 1] : undefined;
  if (!monthName) return year!;
  return day ? `${Number(day)} ${monthName} ${year}` : `${monthName} ${year}`;
}

export const artifactTypeLabels: Record<string, string> = {
  agenda: "Agenda",
  packet: "Packet",
  minutes: "Minutes",
  attachment: "Attachment",
  video: "Video",
  audio: "Audio",
  transcript: "Transcript",
};

/**
 * Where a transcript's text came from (ADR 0004). None of them is an official
 * record unless it says so.
 */
export const transcriptOriginLabels: Record<string, string> = {
  official: "Official transcript",
  platform_captions: "Automatic captions",
  machine: "Machine transcription",
};

/**
 * Formats an offset into a recording.
 * @param ms Milliseconds from the start.
 * @returns Such as "1:02:03" or "4:05".
 */
export function formatOffset(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/**
 * Names an artifact by type, saying whether minutes are draft or approved.
 * @param type The artifact type.
 * @param stage The current version's minutes stage, if any.
 * @returns Such as "Agenda" or "Draft minutes".
 */
export function artifactLabel(type: string, stage?: string | null): string {
  if (type === "minutes" && stage === "draft") return "Draft minutes";
  if (type === "minutes" && stage === "approved") return "Approved minutes";
  return artifactTypeLabels[type] ?? type;
}

/**
 * Short file format name for a media type, shown next to document links.
 * @param mediaType Such as `application/pdf`.
 * @returns Such as "PDF", or `undefined` for web pages and unknown types.
 */
export function formatName(mediaType: string | null): string | undefined {
  if (!mediaType) return undefined;
  if (mediaType === "application/pdf") return "PDF";
  if (mediaType.startsWith("audio/")) return "Audio";
  if (mediaType.startsWith("video/")) return "Video";
  return undefined;
}

/**
 * Parts of an instant in a time zone.
 * @param instant UTC ISO 8601.
 * @param timeZone IANA time zone.
 * @returns Named parts from `Intl.DateTimeFormat`.
 */
function zonedParts(instant: string, timeZone: string): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).formatToParts(new Date(instant));
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

/**
 * A meeting's local date, the way people write it.
 * @param instant UTC ISO 8601.
 * @param timeZone The meeting's IANA time zone.
 * @returns Such as "3 December 2026".
 */
export function formatMeetingDate(instant: string, timeZone: string): string {
  const p = zonedParts(instant, timeZone);
  return `${p.day} ${p.month} ${p.year}`;
}

/**
 * A meeting's local start, with weekday, time and zone.
 * @param instant UTC ISO 8601.
 * @param timeZone The meeting's IANA time zone.
 * @returns Such as "Thursday 3 December 2026, 10:00 am PST".
 */
export function formatMeetingTime(instant: string, timeZone: string): string {
  const p = zonedParts(instant, timeZone);
  const period = (p.dayPeriod ?? "").toLowerCase();
  return `${p.weekday} ${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${period} ${p.timeZoneName}`;
}

/**
 * A moment, such as when an import ran: in the body's time zone on public
 * pages, in the operator's (`runtimeConfig.public.adminTimeZone`) in admin.
 * @param instant UTC ISO 8601.
 * @param timeZone IANA time zone to show it in.
 * @returns Such as "12 December 2026, 1:27 pm PST".
 */
export function formatTimestamp(instant: string, timeZone: string): string {
  const p = zonedParts(instant, timeZone);
  const period = (p.dayPeriod ?? "").toLowerCase();
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${period} ${p.timeZoneName}`;
}
