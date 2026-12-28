import { expect, test } from "vitest";

import { signInEmail, signInLinkUrl } from "./account-email.ts";

test("a sign-in link carries the page that was asked for", () => {
  const link = signInLinkUrl(
    "https://example.org",
    "a+b",
    "/report?about=m&x=1",
  );
  const url = new URL(link);
  expect(url.pathname).toBe("/sign-in/confirm");
  expect(url.searchParams.get("token")).toBe("a+b");
  expect(url.searchParams.get("next")).toBe("/report?about=m&x=1");
  expect(signInEmail(link, 15).text).toContain(link);
});
