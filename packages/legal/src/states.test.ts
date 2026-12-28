import { describe, expect, it } from "vitest";

import { profileFor, stateCodeOf, stateDivisionId, states } from "./index.ts";

describe("states", () => {
  it("covers 50 states and DC once each", () => {
    expect(new Set(states.map((s) => s.code)).size).toBe(51);
    expect(new Set(states.map((s) => s.fips)).size).toBe(51);
  });

  it("finds the state of any division", () => {
    expect(
      profileFor("ocd-division/country:us/state:or/place:happy_valley"),
    ).toEqual({ code: "or", name: "Oregon", fips: "41" });
    expect(stateCodeOf(stateDivisionId("dc"))).toBe("dc");
    expect(profileFor("ocd-division/country:ca/province:bc")).toBeUndefined();
  });
});
