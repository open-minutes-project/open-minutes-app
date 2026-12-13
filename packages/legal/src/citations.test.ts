import { describe, expect, it } from "vitest";

import { parseCitations } from "./citations.ts";
import { profileFor, stateCodeOf, stateDivisionId, states } from "./index.ts";

const oregon = profileFor("ocd-division/country:us/state:or/county:clackamas");
const style = oregon?.citations;
if (style === undefined) throw new Error("Oregon has a citation style");

describe("parseCitations", () => {
  it.each([
    ["ORS 192.660(2)(e)", ["ORS 192.660(2)(e)"]],
    [
      "ORS 192.660 (2)(E) and ORS 192.660(2)(h)",
      ["ORS 192.660(2)(e)", "ORS 192.660(2)(h)"],
    ],
    ["ORS 192.660(2)(e) & (f)", ["ORS 192.660(2)(e)", "ORS 192.660(2)(f)"]],
    [
      "ORS 192.660(2)(f) and (2)(h)",
      ["ORS 192.660(2)(f)", "ORS 192.660(2)(h)"],
    ],
    [
      "Executive Session Pursuant to ORS 192.660(2)(e) & ORS 192.660 (2)(p); under ORS 192.660(2)(e)",
      ["ORS 192.660(2)(e)", "ORS 192.660(2)(p)"],
    ],
    ["pending litigation", []],
  ])("normalizes %j", (text, expected) => {
    expect(parseCitations(text, style)).toStrictEqual(expected);
  });
});

describe("profiles", () => {
  it("covers 50 states and DC once each", () => {
    expect(new Set(states.map((s) => s.code)).size).toBe(51);
    expect(new Set(states.map((s) => s.fips)).size).toBe(51);
  });

  it("finds the state of any division", () => {
    expect(
      stateCodeOf("ocd-division/country:us/state:or/place:happy_valley"),
    ).toBe("or");
    expect(stateCodeOf(stateDivisionId("dc"))).toBe("dc");
    expect(stateCodeOf("ocd-division/country:ca/province:bc")).toBeUndefined();
  });
});
