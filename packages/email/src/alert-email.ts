/**
 * The email the owner gets when a source breaks or recovers (issue #30).
 * Plain text: it's read by one person, on any client.
 */
import type { AlertChange, AlertRun } from "@pma/db";

/** The text of an email, before addressing. */
export interface EmailContent {
  subject: string;
  text: string;
  html?: string;
}

/**
 * Describes one run on a line.
 * @param run The run.
 * @returns e.g. `2026-12-12T06:00:01Z  failed  0 listed: HTTP 503`.
 */
function runLine(run: AlertRun): string {
  const time = `${run.startedAt.slice(0, 19)}Z`;
  const error = run.firstError ? `: ${run.firstError}` : "";
  return `- ${time}  ${run.status}, ${run.meetingsListed} listed${error}`;
}

/**
 * Builds the alert email.
 * @param change What happened to the source's alert.
 * @param siteUrl The site's origin, such as `https://openminutesproject.org`.
 * @returns The subject and text.
 */
export function alertEmail(change: AlertChange, siteUrl: string): EmailContent {
  const name = change.source.name;
  const link = `${siteUrl}/admin/sources/${change.source.id}`;
  if (change.change === "resolved") {
    return {
      subject: `Fixed: ${name} is importing again`,
      text: [
        `${name} had a healthy import run, so its alert is closed.`,
        "",
        ...change.runs.map(runLine),
        "",
        `Source page: ${link}`,
      ].join("\n"),
    };
  }
  const problem =
    change.kind === "failing"
      ? `has failed its last ${change.runs.length} import runs`
      : `has listed no meetings in its last ${change.runs.length} import runs`;
  return {
    subject:
      change.kind === "failing"
        ? `Source failing: ${name}`
        : `Source returning nothing: ${name}`,
    text: [
      `${name} ${problem}.`,
      "",
      "Latest runs, newest first:",
      ...change.runs.map(runLine),
      "",
      `Check it here: ${link}`,
      "",
      "You won't get another email about this until a run succeeds.",
    ].join("\n"),
  };
}
