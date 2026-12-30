import { describe, expect, test } from "vitest";

import {
  confirmationEmail,
  noticeEmail,
  subscriptionLinks,
} from "./subscription-email.ts";

const meeting = {
  id: "meeting_01",
  title: "Business Meeting <draft> - Dec. 17, 2026",
  displayTitle: "Business Meeting <draft>",
  startAt: "2026-12-17T18:00:00Z",
  startTimeUnknown: false,
  timeZone: "America/Los_Angeles",
};

describe("subscription emails", () => {
  test("links carry the token", () => {
    expect(subscriptionLinks("https://example.org", "a+b")).toStrictEqual({
      confirmUrl: "https://example.org/subscriptions/confirm?token=a%2Bb",
      unsubscribeUrl:
        "https://example.org/subscriptions/unsubscribe?token=a%2Bb",
    });
  });

  test("the confirmation links to the confirm page", () => {
    const email = confirmationEmail("City Council", "https://x/confirm");
    expect(email.subject).toBe("Confirm email updates for City Council");
    expect(email.text).toContain("https://x/confirm");
    expect(email.html).toContain('href="https://x/confirm"');
  });

  test("a notice lists news, escapes HTML, and has one-click headers", () => {
    const email = noticeEmail(
      {
        body: {
          id: "body_01",
          name: "City Council",
          place: "City of Portland",
        },
        meetings: [meeting],
        documents: [
          { type: "agenda", meeting },
          { type: "minutes", meeting },
        ],
      },
      { siteUrl: "https://example.org", unsubscribeUrl: "https://u/x" },
    );
    expect(email.subject).toBe(
      "City Council, City of Portland: new meeting; agenda, minutes posted",
    );
    expect(email.text).toContain(
      "- New meeting: Business Meeting <draft>, Thursday, December 17, 2026 at 10:00 AM PST\n  https://example.org/meetings/meeting_01",
    );
    expect(email.html).toContain("Business Meeting &lt;draft&gt;");
    expect(email.headers).toStrictEqual({
      "List-Unsubscribe": "<https://u/x>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });
});
