import { localDate, slugify } from "@pma/db";

/**
 * Canonical page path for a jurisdiction. The ID does the lookup; the slug is
 * only for people reading the URL, so a rename changes it without breaking
 * old links.
 * @param jurisdiction The jurisdiction's ID and current name.
 * @param jurisdiction.id Its TypeID.
 * @param jurisdiction.name Its current name.
 * @returns A path such as `/jurisdictions/jurisdiction_01…/clackamas-county`.
 */
export function jurisdictionPath(jurisdiction: {
  id: string;
  name: string;
}): string {
  return `/jurisdictions/${jurisdiction.id}/${slugify(jurisdiction.name)}`;
}

/**
 * Canonical page path for a body. See {@link jurisdictionPath}.
 * @param body The body's ID and current name.
 * @param body.id Its TypeID.
 * @param body.name Its current name.
 * @returns A path such as `/bodies/body_01…/city-council`.
 */
export function bodyPath(body: { id: string; name: string }): string {
  return `/bodies/${body.id}/${slugify(body.name)}`;
}

/**
 * Canonical page path for a meeting: the ID, then its title and local date
 * for people reading the URL. See {@link jurisdictionPath}.
 * @param meeting The meeting's ID, title, start and time zone.
 * @param meeting.id Its TypeID.
 * @param meeting.title Its current title.
 * @param meeting.startAt Its start, UTC ISO 8601.
 * @param meeting.timeZone Its IANA time zone.
 * @returns A path such as `/meetings/meeting_01…/business-meeting-2026-12-03`.
 */
export function meetingPath(meeting: {
  id: string;
  title: string;
  startAt: string;
  timeZone: string;
}): string {
  const date = localDate(meeting.startAt, meeting.timeZone);
  return `/meetings/${meeting.id}/${slugify(meeting.title)}-${date}`;
}

/**
 * Canonical page path for a person. See {@link jurisdictionPath}.
 * @param person The person's ID and current name.
 * @param person.id Their TypeID.
 * @param person.name Their current name.
 * @returns A path such as `/people/person_01…/craig-roberts`.
 */
export function personPath(person: { id: string; name: string }): string {
  return `/people/${person.id}/${slugify(person.name)}`;
}
