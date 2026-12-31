/** Words for proposals and roles, shared by the account and review pages. */

import { formatMeetingTime } from "./dates";

export const proposalStatusLabels: Record<string, string> = {
  pending: "Waiting for review",
  approved: "Approved",
  rejected: "Not accepted",
  withdrawn: "Withdrawn",
  closed: "Handled",
};

export const proposalKindLabels: Record<string, string> = {
  meeting: "Change to meeting details",
  press: "News article",
  report: "Problem report",
  record: "Missing record",
  channel: "Recording channel",
  place: "Public body or place to add",
  speakers: "Speakers' names",
  link: "Wrong link",
};

/** What can be wrong with a link; matches `LINK_PROBLEMS`. */
export const linkProblemLabels: Record<string, string> = {
  broken: "It doesn't open",
  other_meeting: "It opens a different meeting",
  other_record: "It opens a different kind of record",
  other: "Something else",
};

/** Records a person may add a link for; matches `LINKABLE_RECORD_TYPES`. */
export const linkableRecordTypes = [
  "agenda",
  "packet",
  "minutes",
  "video",
  "audio",
] as const;

export const roleLabels: Record<string, string> = {
  reader: "Reader",
  contributor: "Contributor",
  admin: "Admin",
};

export const meetingFieldLabels: Record<string, string> = {
  title: "Title",
  status: "Status",
  start_at: "Start date and time",
  end_at: "End date and time",
  time_zone: "Time zone",
  location: "Where",
  closed: "Closed to the public",
  url: "Official page",
};

export const meetingStatusLabels: Record<string, string> = {
  scheduled: "Scheduled",
  held: "Held",
  cancelled: "Cancelled",
  rescheduled: "Rescheduled",
};

/**
 * Shows a meeting field's value to people.
 * @param field The column, such as `start_at`.
 * @param value The stored value.
 * @param timeZone The meeting's time zone.
 * @param locale From `useLocale()`.
 * @returns Text; "(none)" for an empty value.
 */
export function showMeetingValue(
  field: string,
  value: unknown,
  timeZone: string | null,
  locale: string,
): string {
  if (value === null || value === undefined || value === "") return "(none)";
  if (
    (field === "start_at" || field === "end_at") &&
    typeof value === "string" &&
    timeZone
  ) {
    return formatMeetingTime(value, timeZone, locale);
  }
  if (field === "status")
    return meetingStatusLabels[String(value)] ?? String(value);
  if (field === "closed") return value ? "Yes" : "No";
  return String(value);
}

/**
 * What to say beside a start time field that shows a stand-in midnight.
 * @param unknown Whether only the meeting's date is known.
 * @returns The hint, or `undefined` when the time is known.
 */
export function unknownStartHint(unknown: boolean): string | undefined {
  return unknown
    ? "The publisher didn't give one, so this shows midnight. Change it only if you know the time."
    : undefined;
}
