import { describe, expect, it } from "vitest";

import { findPath, findSearchMaxLength, parseFindQuery } from "./find-query.ts";

describe("parseFindQuery", () => {
  it("defaults an empty query to the first page of everything", () => {
    expect(parseFindQuery({})).toEqual({
      show: "all",
      query: "",
      state: "",
      kind: "",
      includeDissolved: false,
      page: 1,
    });
  });

  it("trims the first search value and bounds its length", () => {
    expect(
      parseFindQuery({
        q: ["  Happy Valley  ", "ignored"],
      }),
    ).toMatchObject({ query: "Happy Valley" });
    expect(
      parseFindQuery({
        q: "x".repeat(findSearchMaxLength + 10),
      }).query,
    ).toHaveLength(findSearchMaxLength);
  });

  it("accepts the common truthy checkbox values", () => {
    for (const dissolved of ["1", "true", "on", "yes", " YES "]) {
      expect(parseFindQuery({ dissolved }).includeDissolved).toBe(true);
    }
    for (const dissolved of ["", "0", "false", "off", "no", undefined]) {
      expect(parseFindQuery({ dissolved }).includeDissolved).toBe(false);
    }
  });

  it("normalizes invalid pages and uses the first repeated value", () => {
    expect(parseFindQuery({ page: "0" }).page).toBe(1);
    expect(parseFindQuery({ page: "-4" }).page).toBe(1);
    expect(parseFindQuery({ page: "2.9" }).page).toBe(2);
    expect(parseFindQuery({ page: "nope" }).page).toBe(1);
    expect(parseFindQuery({ page: ["3", "9"] }).page).toBe(3);
  });
});

describe("findPath", () => {
  it("leaves out filters at their default", () => {
    expect(findPath()).toBe("/find");
    expect(findPath(parseFindQuery({ show: "nope", page: "1" }))).toBe("/find");
  });

  it("sends the unfiltered list of places to Browse, which opens with it", () => {
    expect(findPath({ show: "places", page: 2 })).toBe("/find");
    expect(findPath({ show: "places", state: "or" })).toBe(
      "/find?show=places&state=or",
    );
    expect(findPath({ show: "bodies" })).toBe("/find?show=bodies");
  });

  it("round-trips every filter", () => {
    const filters = parseFindQuery({
      show: "bodies",
      q: "parks & rec",
      state: "OR",
      kind: "city",
      dissolved: "1",
      page: "2",
    });
    const path = findPath(filters);
    expect(path).toBe(
      "/find?show=bodies&q=parks+%26+rec&state=or&kind=city&dissolved=1&page=2",
    );
    const params = new URL(path, "https://example.org").searchParams;
    expect(parseFindQuery(Object.fromEntries(params))).toEqual(filters);
  });
});
