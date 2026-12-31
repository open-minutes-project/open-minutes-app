/**
 * Emails to people with an account (ADR 0012): a note when a proposal is
 * decided. Plain text.
 */
import type { EmailContent } from "./alert-email.ts";
import { SITE_NAME } from "./subscription-email.ts";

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
