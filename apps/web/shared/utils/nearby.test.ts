import { describe, expect, it } from "vitest";

import {
  cityMaxLength,
  formatPlace,
  parsePlace,
  placeFromCf,
} from "./nearby.ts";

describe("the place cookie", () => {
  it("reads back what it writes", () => {
    for (const place of [
      { state: "or", city: "Happy Valley" },
      { state: "dc", city: null },
    ]) {
      expect(parsePlace(formatPlace(place))).toEqual(place);
    }
  });

  it("rejects unknown states and limits the city", () => {
    expect(parsePlace("zz~Nowhere")).toBeNull();
    expect(parsePlace("")).toBeNull();
    expect(parsePlace(null)).toBeNull();
    expect(parsePlace("or~  ")).toEqual({ state: "or", city: null });
    expect(parsePlace(`or~${"x".repeat(500)}`)?.city).toHaveLength(
      cityMaxLength,
    );
  });
});

describe("placeFromCf", () => {
  it("reads a US state and city", () => {
    expect(
      placeFromCf({ country: "US", regionCode: "OR", city: "Portland" }),
    ).toEqual({ state: "or", city: "Portland" });
    expect(placeFromCf({ country: "US", regionCode: "OR" })).toEqual({
      state: "or",
      city: null,
    });
  });

  it("knows nothing abroad, in territories or without an estimate", () => {
    // Western Australia shares Washington's code.
    expect(
      placeFromCf({ country: "AU", regionCode: "WA", city: "Perth" }),
    ).toBeNull();
    expect(placeFromCf({ country: "PR", regionCode: null })).toBeNull();
    expect(placeFromCf({ country: "US" })).toBeNull();
    expect(placeFromCf(null)).toBeNull();
  });
});
