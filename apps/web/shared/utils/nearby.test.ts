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
      { state: "or", city: "Happy Valley", zip: null, county: null },
      { state: "dc", city: null, zip: null, county: null },
      { state: "or", city: null, zip: "97035", county: null },
      { state: "or", city: null, zip: "97035", county: "051" },
    ]) {
      expect(parsePlace(formatPlace(place))).toEqual(place);
    }
  });

  it("still reads cookies from before ZIP codes", () => {
    const rest = { zip: null, county: null };
    expect(parsePlace("or")).toEqual({ state: "or", city: null, ...rest });
    expect(parsePlace("or~Happy Valley")).toEqual({
      state: "or",
      city: "Happy Valley",
      ...rest,
    });
  });

  it("tells ZIP codes from cities", () => {
    expect(parsePlace("or~97035-1234")).toMatchObject({
      city: null,
      zip: "97035",
    });
    expect(parsePlace("or~9703")).toMatchObject({ city: "9703", zip: null });
    // Only a ZIP can have a county.
    expect(parsePlace("or~Happy Valley~051")?.county).toBeNull();
    expect(parsePlace("zz~97035~051")).toBeNull();
  });

  it("rejects unknown states and limits the city", () => {
    expect(parsePlace("zz~Nowhere")).toBeNull();
    expect(parsePlace("")).toBeNull();
    expect(parsePlace(null)).toBeNull();
    expect(parsePlace("or~  ")).toMatchObject({
      state: "or",
      city: null,
    });
    expect(parsePlace(`or~${"x".repeat(500)}`)?.city).toHaveLength(
      cityMaxLength,
    );
  });
});

describe("placeFromCf", () => {
  it("reads a US state and city", () => {
    expect(
      placeFromCf({ country: "US", regionCode: "OR", city: "Portland" }),
    ).toEqual({ state: "or", city: "Portland", zip: null, county: null });
    expect(placeFromCf({ country: "US", regionCode: "OR" })).toMatchObject({
      state: "or",
      city: null,
    });
  });

  it("reads the ZIP code alongside the city", () => {
    const cf = { country: "US", regionCode: "OR", city: "Boring" };
    expect(placeFromCf({ ...cf, postalCode: "97009" })).toMatchObject({
      city: "Boring",
      zip: "97009",
    });
    expect(placeFromCf({ ...cf, postalCode: "?" })?.zip).toBeNull();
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
