// cspell:ignore Coeur coeur Alene alene Cañon
import { describe, expect, it } from "vitest";

import { ocdDivisionId, ocdSlug, stateTimeZones } from "./divisions.ts";
import { states } from "./states.ts";

describe("division IDs", () => {
  it("follow OCD conventions", () => {
    expect(ocdDivisionId("or", "city", "City of Happy Valley")).toBe(
      "ocd-division/country:us/state:or/place:happy_valley",
    );
    expect(ocdDivisionId("or", "county", "Clackamas County")).toBe(
      "ocd-division/country:us/state:or/county:clackamas",
    );
    expect(ocdDivisionId("la", "county", "Orleans Parish")).toBe(
      "ocd-division/country:us/state:la/county:orleans",
    );
    expect(
      ocdDivisionId("or", "school_district", "North Clackamas School District"),
    ).toBe("ocd-division/country:us/state:or/school_district:north_clackamas");
    expect(ocdDivisionId("dc", "state", "District of Columbia")).toBe(
      "ocd-division/country:us/district:dc",
    );
  });

  it("keep only the characters OCD allows", () => {
    expect(ocdSlug("Coeur d'Alene")).toBe("coeur_d'alene");
    expect(ocdSlug("Cañon City, Colo.")).toBe("canon_city_colo.");
  });

  it("know every state's zone", () => {
    expect(states.filter((s) => !stateTimeZones[s.code])).toEqual([]);
  });
});
