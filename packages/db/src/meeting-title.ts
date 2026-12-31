/**
 * How meetings are named on pages, in feeds and in email. The stored title is
 * the source's own wording and stays as it is; these names leave out what the
 * page around them already says.
 */
import { sql } from "kysely";

import { localDate } from "./local-dates.ts";
import {
  labelSeparator,
  meetingLabel,
  type LabeledMeeting,
} from "./meeting-label.ts";
import type { MeetingStatus } from "./schema.ts";

/** What's needed to name a meeting. */
export interface TitledMeeting extends LabeledMeeting {
  /** The stored title. */
  title: string;
  status: MeetingStatus;
}

const months = [
  "january|jan",
  "february|feb",
  "march|mar",
  "april|apr",
  "may",
  "june|jun",
  "july|jul",
  "august|aug",
  "september|sept|sep",
  "october|oct",
  "november|nov",
  "december|dec",
];
const monthDay = String.raw`(?<month>${months.join("|")})\.?\s+(?<day>\d{1,2})`;

/** A date at the end of a title, such as " - Sept. 3, 2026". */
const endDate = new RegExp(
  String.raw`(?:^|\s*[-–—,:|]\s*|\s+)${monthDay},?\s+(?<year>\d{4})$`,
  "iu",
);

/**
 * Words before a date that need it, or the first half of a range of dates:
 * "Minutes of June 17, 2026", "June 16 - June 17, 2026".
 */
const needsDate = new RegExp(
  String.raw`(?:\b(?:of|for|on|from|to|through|until|and)|\b${monthDay})$`,
  "iu",
);

const cancellationNotice = /^there will be no\b/iu;

/**
 * Removes a meeting's own local date from the end of its title.
 * @param meeting The meeting.
 * @returns The rest of the title; all of it when it ends in no date, or in
 *   another one.
 */
function withoutOwnDate(meeting: TitledMeeting): string {
  const title = meeting.title.trim();
  const found = endDate.exec(title);
  if (!found?.groups) return title;
  const { month = "", day = "", year = "" } = found.groups;
  const monthNumber =
    months.findIndex((m) => m.split("|").includes(month.toLowerCase())) + 1;
  const date = `${year}-${String(monthNumber).padStart(2, "0")}-${day.padStart(2, "0")}`;
  const rest = title.slice(0, found.index);
  return date === localDate(meeting.startAt, meeting.timeZone) &&
    !needsDate.test(rest)
    ? rest
    : title;
}

/**
 * A meeting's title for showing beside its date and body: without its own
 * date at the end, and as the body's name when nothing else is left. A label
 * follows when the body has other meetings it could be mistaken for.
 * @param meeting The meeting.
 * @param bodyName Its convening body's name, if it has one.
 * @returns Such as "Business Meeting" for "Business Meeting - June 17, 2026",
 *   or "City Council · 9:30 AM" on a day with two.
 */
export function meetingDisplayTitle(
  meeting: TitledMeeting,
  bodyName: string | null,
): string {
  if (bodyName && meetingNotice(meeting)) return bodyName;
  const title = withoutOwnDate(meeting) || bodyName || meeting.title;
  const label = meetingLabel(meeting);
  return label ? `${title}${labelSeparator}${label}` : title;
}

/**
 * The publisher's notice that stands in for a cancelled meeting's title. It
 * may cover more dates than the meeting's own, so its page quotes it.
 * @param meeting The meeting.
 * @returns Such as "There will be no Board meetings November 23-30, 2026", or
 *   `null` for any other title.
 */
export function meetingNotice(
  meeting: Pick<TitledMeeting, "title" | "status">,
): string | null {
  const title = meeting.title.trim();
  return meeting.status === "cancelled" && cancellationNotice.test(title)
    ? title
    : null;
}

/**
 * A body's name with its place, for anywhere outside the place's own pages,
 * since many places have a "City Council".
 * @param body The body.
 * @param body.name Its name.
 * @param body.place Its place's name.
 * @returns Such as "City Council, City of Portland".
 */
export function bodyInPlace(body: { name: string; place: string }): string {
  return `${body.name}, ${body.place}`;
}

/**
 * A meeting's name where nothing around it says who held it, such as in a
 * calendar app.
 * @param displayTitle From {@link meetingDisplayTitle}.
 * @param body The convening body, if any.
 * @param body.name Its name.
 * @param body.place Its place's name.
 * @returns Such as "Business Meeting, Board of County Commissioners,
 *   Clackamas County", naming the body once.
 */
export function meetingFullName(
  displayTitle: string,
  body: { name: string; place: string } | undefined,
): string {
  if (!body) return displayTitle;
  return displayTitle === body.name ||
    displayTitle.startsWith(`${body.name}${labelSeparator}`)
    ? `${displayTitle}, ${body.place}`
    : `${displayTitle}, ${bodyInPlace(body)}`;
}

/**
 * Adds the display title to a meeting row that carries its convening body.
 * @param row The row.
 * @returns The row with `displayTitle` and booleans, without what only it
 *   needed.
 */
export function withDisplayTitle<
  T extends TitledMeeting & { conveningBody: string | null },
>(
  row: T,
): Omit<T, "conveningBody" | "location" | "sameTitle" | "startTimeUnknown"> & {
  displayTitle: string;
  startTimeUnknown: boolean;
} {
  const {
    conveningBody,
    location: _,
    sameTitle: __,
    startTimeUnknown,
    ...meeting
  } = row;
  return Object.assign(meeting, {
    startTimeUnknown: Boolean(startTimeUnknown),
    displayTitle: meetingDisplayTitle(row, conveningBody),
  });
}

/**
 * The name of a meeting's convening body. The calling query must alias the
 * meeting table as `m`.
 * @returns A correlated subquery for the `conveningBody` column.
 */
export function conveningBodyName() {
  return sql<string | null>`(
    SELECT cb.name FROM meeting_body AS cmb
    INNER JOIN body AS cb ON cb.id = cmb.body_id
    WHERE cmb.meeting_id = m.id
    ORDER BY cmb.position, cb.name LIMIT 1
  )`;
}
