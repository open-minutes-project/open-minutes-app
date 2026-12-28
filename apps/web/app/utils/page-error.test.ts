import { describe, expect, it } from "vitest";

import { pageError, pageErrorText } from "./page-error.ts";

describe("a page's failed lookup", () => {
  it("keeps a 404, and names what's missing", () => {
    expect(
      pageError({ statusCode: 404, data: {} }, "Meeting not found"),
    ).toEqual({
      statusCode: 404,
      statusMessage: "Meeting not found",
      fatal: true,
    });
  });

  it("is a 404 when the lookup worked but the address fits nothing", () => {
    expect(pageError(null).statusCode).toBe(404);
  });

  it.each([500, 502, 429])("keeps a %i, and never says missing", (status) => {
    const error = pageError(
      { statusCode: status, data: { statusCode: status } },
      "Meeting not found",
    );
    expect(error.statusCode).toBe(status);
    expect(error.statusMessage).not.toContain("not found");
  });

  it("is a 503 when no response came back", () => {
    expect(pageError({}).statusCode).toBe(503);
    expect(pageError({ statusCode: 500 }).statusCode).toBe(503);
  });
});

describe("the error page's words", () => {
  it("names a missing record once", () => {
    expect(
      pageErrorText({ statusCode: 404, statusMessage: "Meeting not found" }),
    ).toEqual({ heading: "Meeting not found", kind: "missing" });
  });

  it("never repeats an unknown address", () => {
    expect(
      pageErrorText({
        statusCode: 404,
        statusMessage: "Page not found: /no-such-page",
      }).heading,
    ).toBe("Page not found");
  });

  it("never shows internal text or says a failed page is missing", () => {
    expect(
      pageErrorText({ statusCode: 500, statusMessage: "D1_ERROR: locked" }),
    ).toEqual({ heading: "Something went wrong on our side", kind: "ours" });
    expect(pageErrorText({}).kind).toBe("ours");
  });

  it("keeps other refusals general", () => {
    expect(
      pageErrorText({ statusCode: 403, statusMessage: "Admins only" }),
    ).toEqual({ heading: "This page can’t be opened", kind: "refused" });
  });
});
