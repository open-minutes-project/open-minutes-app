/**
 * Emails to signed-in people (ADR 0012): the sign-in link, and a note when a
 * proposal is decided. Plain text with a minimal HTML part.
 */
import type { EmailContent } from "./alert-email.ts";
import { SITE_NAME } from "./subscription-email.ts";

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
 * The page a sign-in link opens. It asks for a click before signing in, so
 * mail scanners that follow links don't use up the link.
 * @param siteUrl The site's origin.
 * @param token The sign-in token.
 * @param next The page to open after signing in, already checked.
 * @returns The URL.
 */
export function signInLinkUrl(
  siteUrl: string,
  token: string,
  next: string,
): string {
  const query = new URLSearchParams({ token, next });
  return `${siteUrl}/sign-in/confirm?${query}`;
}

/**
 * The sign-in email.
 * @param url The link from `signInLinkUrl`.
 * @param minutes How long the link works.
 * @returns The subject, text and HTML.
 */
export function signInEmail(url: string, minutes: number): EmailContent {
  return {
    subject: `Sign in to ${SITE_NAME}`,
    text: [
      `Someone, hopefully you, asked to sign in to ${SITE_NAME} with this address.`,
      "",
      `Sign in here (works once, for ${minutes} minutes): ${url}`,
      "",
      "If it wasn't you, ignore this email. Nothing happens until the link is used.",
    ].join("\n"),
    html: `<!doctype html><html lang="en"><body style="font-family: sans-serif; line-height: 1.5"><p>Someone, hopefully you, asked to sign in to ${SITE_NAME} with this address.</p><p><a href="${escapeHtml(url)}">Sign in</a> (works once, for ${minutes} minutes)</p><p>If it wasn't you, ignore this email. Nothing happens until the link is used.</p></body></html>`,
  };
}

/**
 * The note a contributor gets when an admin decides their proposal.
 * @param decision What was decided.
 * @param decision.approved Whether it was approved.
 * @param decision.what What the proposal was about, such as a meeting's title.
 * @param decision.note The reviewer's note, if any.
 * @param decision.pageUrl The page it was about.
 * @param decision.accountUrl Where to see proposals and turn these emails off.
 * @returns The subject and text.
 */
export function decisionEmail(decision: {
  approved: boolean;
  what: string;
  note: string | null;
  pageUrl: string;
  accountUrl: string;
}): EmailContent {
  const outcome = decision.approved ? "approved" : "not accepted";
  return {
    subject: `Your suggestion was ${outcome}: ${decision.what}`,
    text: [
      `Your suggested change to "${decision.what}" was ${outcome}.`,
      ...(decision.note ? ["", `The reviewer wrote: ${decision.note}`] : []),
      "",
      `The page: ${decision.pageUrl}`,
      "",
      `Your suggestions, and a switch for these emails: ${decision.accountUrl}`,
      "",
      `Thank you for helping ${SITE_NAME}.`,
    ].join("\n"),
  };
}
