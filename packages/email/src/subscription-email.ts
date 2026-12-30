/**
 * Emails to subscribers: the double opt-in confirmation, and
 * notices of new meetings and documents. Each notice carries RFC 8058
 * one-click unsubscribe headers pointing at the app.
 */
import {
  bodyInPlace,
  type BodyNotice,
  type NoticeDocument,
  type NoticeMeeting,
} from "@pma/db";
import { readableDateTime } from "@pma/feeds";

import type { EmailContent } from "./alert-email.ts";

/** The site's name, as emails sign off. */
export const SITE_NAME = "Open Minutes Project";

/**
 * Escapes text for HTML.
 * @param text Plain text.
 * @returns Text safe inside elements and quoted attributes.
 */
function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Wraps paragraphs in a minimal HTML document.
 * @param paragraphs HTML fragments, already escaped.
 * @returns The document.
 */
function htmlDocument(paragraphs: string[]): string {
  return `<!doctype html><html lang="en"><body style="font-family: sans-serif; line-height: 1.5">${paragraphs.join("")}</body></html>`;
}

/**
 * The double opt-in email.
 * @param bodyName The body being followed, with its place.
 * @param confirmUrl The link that confirms.
 * @returns The subject, text and HTML.
 */
export function confirmationEmail(
  bodyName: string,
  confirmUrl: string,
): EmailContent {
  const body = escapeHtml(bodyName);
  return {
    subject: `Confirm email updates for ${bodyName}`,
    text: [
      `Someone, hopefully you, asked ${SITE_NAME} to email this address about ${bodyName}'s meetings.`,
      "",
      `Confirm here: ${confirmUrl}`,
      "",
      "If it wasn't you, ignore this email. You won't hear from us again.",
    ].join("\n"),
    html: htmlDocument([
      `<p>Someone, hopefully you, asked ${SITE_NAME} to email this address about ${body}'s meetings.</p>`,
      `<p><a href="${escapeHtml(confirmUrl)}">Confirm email updates</a></p>`,
      "<p>If it wasn't you, ignore this email. You won't hear from us again.</p>",
    ]),
  };
}

const documentNames: Record<NoticeDocument["type"], string> = {
  agenda: "Agenda",
  packet: "Agenda packet",
  minutes: "Minutes",
};

/** A line of a notice, as text and HTML. */
interface NoticeLine {
  text: string;
  html: string;
}

/**
 * Describes a meeting with a link.
 * @param meeting The meeting.
 * @param siteUrl The site's origin.
 * @param prefix Words before the title, such as "Agenda posted:".
 * @returns The line.
 */
function meetingLine(
  meeting: NoticeMeeting,
  siteUrl: string,
  prefix: string,
): NoticeLine {
  const when = readableDateTime(
    meeting.startAt,
    meeting.timeZone,
    meeting.startTimeUnknown,
  );
  const url = `${siteUrl}/meetings/${meeting.id}`;
  return {
    text: `- ${prefix}${meeting.displayTitle}, ${when}\n  ${url}`,
    html: `<li>${escapeHtml(prefix)}<a href="${escapeHtml(url)}">${escapeHtml(meeting.displayTitle)}</a>, ${escapeHtml(when)}</li>`,
  };
}

/**
 * The subject for a notice.
 * @param notice What's new.
 * @returns e.g. `City Council, City of Portland: 2 new meetings; agenda posted`.
 */
function noticeSubject(notice: BodyNotice): string {
  const parts: string[] = [];
  const meetings = notice.meetings.length;
  if (meetings > 0) {
    parts.push(meetings === 1 ? "new meeting" : `${meetings} new meetings`);
  }
  const types = [...new Set(notice.documents.map((d) => d.type))];
  if (types.length > 0) {
    const names = types.map((t) => documentNames[t].toLowerCase());
    parts.push(`${names.join(", ")} posted`);
  }
  return `${bodyInPlace(notice.body)}: ${parts.join("; ")}`;
}

/**
 * A notice to one subscriber about one body.
 * @param notice What's new.
 * @param links The site's origin and this subscriber's unsubscribe link.
 * @param links.siteUrl The site's origin.
 * @param links.unsubscribeUrl The subscriber's one-click unsubscribe link.
 * @returns The subject, text, HTML and unsubscribe headers.
 */
export function noticeEmail(
  notice: BodyNotice,
  links: { siteUrl: string; unsubscribeUrl: string },
): EmailContent & { headers: Record<string, string> } {
  const { siteUrl, unsubscribeUrl } = links;
  const lines = [
    ...notice.meetings.map((m) => meetingLine(m, siteUrl, "New meeting: ")),
    ...notice.documents.map((d) =>
      meetingLine(d.meeting, siteUrl, `${documentNames[d.type]} posted: `),
    ),
  ];
  const bodyUrl = `${siteUrl}/bodies/${notice.body.id}`;
  const name = escapeHtml(bodyInPlace(notice.body));
  return {
    subject: noticeSubject(notice),
    text: [
      `New from ${bodyInPlace(notice.body)}:`,
      "",
      ...lines.map((l) => l.text),
      "",
      `All meetings: ${bodyUrl}`,
      "",
      `You're getting this because you subscribed on ${SITE_NAME}.`,
      `Unsubscribe: ${unsubscribeUrl}`,
    ].join("\n"),
    html: htmlDocument([
      `<p>New from <a href="${escapeHtml(bodyUrl)}">${name}</a>:</p>`,
      `<ul>${lines.map((l) => l.html).join("")}</ul>`,
      `<p style="font-size: 0.875em">You're getting this because you subscribed on ${SITE_NAME}. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a></p>`,
    ]),
    headers: {
      "List-Unsubscribe": `<${unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

/**
 * A subscription's confirm and unsubscribe links.
 * @param siteUrl The site's origin.
 * @param token The subscription's token.
 * @returns Both links.
 */
export function subscriptionLinks(
  siteUrl: string,
  token: string,
): { confirmUrl: string; unsubscribeUrl: string } {
  const query = `token=${encodeURIComponent(token)}`;
  return {
    confirmUrl: `${siteUrl}/subscriptions/confirm?${query}`,
    unsubscribeUrl: `${siteUrl}/subscriptions/unsubscribe?${query}`,
  };
}
