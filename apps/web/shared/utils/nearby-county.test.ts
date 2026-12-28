import { describe, expect, it } from "vitest";

import { countyNote, finderName, type NearbyWhere } from "./nearby-county.ts";

const multnomah = { state: "or", fips: "051", name: "Multnomah County" };
const near: NearbyWhere = {
  place: { state: "or", city: null, zip: "97035", county: null },
  picked: true,
  scope: "local",
  county: {
    state: "or",
    fips: "005",
    name: "Clackamas County",
    largest: true,
    others: [multnomah],
  },
};
const alone = { ...near.county!, others: [] };
const switched = { ...near.county!, largest: false };
const boring = { ...near.place, city: "Boring", zip: "97009" };

describe("countyNote", () => {
  it("says a county is the largest part only when there are others", () => {
    expect(countyNote(near)).toBe(
      "Showing Clackamas County, the largest part of this ZIP.",
    );
    for (const county of [alone, switched]) {
      expect(countyNote({ ...near, county })).toBe("Showing Clackamas County.");
    }
    expect(countyNote({ ...near, county: null })).toBeNull();
  });

  it("names a guessed ZIP", () => {
    expect(countyNote({ ...near, picked: false, place: boring })).toBe(
      "Showing Clackamas County, the largest part of ZIP code 97009.",
    );
  });

  it("doesn't claim to show a county with nothing tracked", () => {
    const state = { ...near, scope: "state" } as const;
    expect(countyNote(state)).toBe(
      "The largest part of this ZIP is in Clackamas County.",
    );
    expect(countyNote({ ...state, county: alone })).toBe(
      "This ZIP is in Clackamas County.",
    );
    expect(countyNote({ ...state, county: switched })).toBe(
      "Part of this ZIP is in Clackamas County.",
    );
  });
});

describe("finderName", () => {
  it("uses the county for a ZIP and keeps a known city", () => {
    expect(finderName(near)).toBe("Clackamas County");
    expect(finderName({ ...near, place: boring })).toBe("Boring");
    expect(finderName({ ...near, county: null })).toBeNull();
  });

  it("leaves out counties no government is named for", () => {
    const county = { ...alone, name: "Capitol Planning Region" };
    expect(finderName({ ...near, county })).toBeNull();
  });
});
