import { describe, expect, test } from "vitest";

import { describeRefusal, isRefusal } from "./polite.ts";

describe("isRefusal", () => {
  test.each([
    [401, true],
    [403, true],
    [429, true],
    [200, false],
    [404, false],
    [500, false],
  ])("%i → %s", (status, expected) => {
    expect(isRefusal(status)).toBe(expected);
  });
});

describe("describeRefusal", () => {
  test("keeps telling headers and the start of the body, leaving the body readable", async () => {
    const response = new Response(`<h1>Access denied</h1>${"x".repeat(600)}`, {
      status: 403,
      headers: {
        server: "Microsoft-Azure-Application-Gateway/v2",
        "content-type": "text/html",
        "set-cookie": "session=secret",
      },
    });
    const refusal = await describeRefusal(
      "https://webapi.legistar.com/v1/oregonmetro/events",
      response,
    );
    expect(refusal).toMatchObject({
      url: "https://webapi.legistar.com/v1/oregonmetro/events",
      status: 403,
      headers: {
        server: "Microsoft-Azure-Application-Gateway/v2",
        "content-type": "text/html",
      },
    });
    expect(refusal.headers).not.toHaveProperty("set-cookie");
    expect(refusal.body).toHaveLength(500);
    expect(refusal.body.startsWith("<h1>Access denied</h1>")).toBe(true);
    expect((await response.text()).length).toBeGreaterThan(500);
  });
});
