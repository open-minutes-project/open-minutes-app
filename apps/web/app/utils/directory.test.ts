import { describe, expect, it } from "vitest";

import { placeLocation } from "./directory.ts";

describe("place locations", () => {
  it.each([
    ["city", "or", "MULTNOMAH", "Multnomah County, Oregon"],
    ["city", "la", "ORLEANS", "Orleans Parish, Louisiana"],
    ["township", "ct", "CAPITOL", "Capitol planning region, Connecticut"],
    ["city", "md", "BALTIMORE CITY", "Baltimore City, Maryland"],
    ["city", "ny", "NEW YORK CITY ", "New York City, New York"],
    ["special_district", "va", "JAMES CITY", "James City County, Virginia"],
    [
      "city",
      "hi",
      "HONOLULU CITY AND COUNTY",
      "Honolulu City and County, Hawaii",
    ],
    [
      "city",
      "ak",
      "MATANUSKA-SUSITNA BOROUGH",
      "Matanuska-Susitna Borough, Alaska",
    ],
    ["city", "ak", "NOME CENSUS AREA", "Nome Census Area, Alaska"],
    ["city", "ak", "ANCHORAGE MUNICIPALITY", "Anchorage Municipality, Alaska"],
  ])(
    "names the county for a %s in %s listed as %s",
    (kind, state, area, text) => {
      expect(placeLocation(kind, state, area)).toBe(text);
    },
  );

  it("gives only the state where a county adds nothing", () => {
    expect(placeLocation("county", "al", "DALE")).toBe("Alabama");
    expect(placeLocation("city", "dc", "WASHINGTON DC")).toBe(
      "District of Columbia",
    );
    expect(placeLocation("regional", "or", null)).toBe("Oregon");
  });
});
