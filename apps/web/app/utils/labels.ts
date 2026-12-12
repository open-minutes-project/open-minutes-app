/** Display labels for coded values from the database. */

export const jurisdictionKindLabels: Record<string, string> = {
  county: "County",
  city: "City",
  school_district: "School district",
  special_district: "Special district",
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
