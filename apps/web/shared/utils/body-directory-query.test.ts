import { describe, expect, it } from "vitest";

import {
  bodyDirectorySearchMaxLength,
  parseBodyDirectoryQuery,
} from "./body-directory-query.ts";

describe("parseBodyDirectoryQuery", () => {
  it("defaults an empty query to the active first page", () => {
    expect(parseBodyDirectoryQuery({})).toEqual({
      query: "",
      includeDissolved: false,
      page: 1,
    });
  });

  it("trims the first search value and bounds its length", () => {
    expect(
      parseBodyDirectoryQuery({
        q: ["  Happy Valley  ", "ignored"],
      }),
    ).toMatchObject({ query: "Happy Valley" });
    expect(
      parseBodyDirectoryQuery({
        q: "x".repeat(bodyDirectorySearchMaxLength + 10),
      }).query,
    ).toHaveLength(bodyDirectorySearchMaxLength);
  });

  it("accepts the common truthy checkbox values", () => {
    for (const dissolved of ["1", "true", "on", "yes", " YES "]) {
      expect(parseBodyDirectoryQuery({ dissolved }).includeDissolved).toBe(
        true,
      );
    }
    for (const dissolved of ["", "0", "false", "off", "no", undefined]) {
      expect(parseBodyDirectoryQuery({ dissolved }).includeDissolved).toBe(
        false,
      );
    }
  });

  it("normalizes invalid pages and uses the first repeated value", () => {
    expect(parseBodyDirectoryQuery({ page: "0" }).page).toBe(1);
    expect(parseBodyDirectoryQuery({ page: "-4" }).page).toBe(1);
    expect(parseBodyDirectoryQuery({ page: "2.9" }).page).toBe(2);
    expect(parseBodyDirectoryQuery({ page: "nope" }).page).toBe(1);
    expect(parseBodyDirectoryQuery({ page: ["3", "9"] }).page).toBe(3);
  });
});
