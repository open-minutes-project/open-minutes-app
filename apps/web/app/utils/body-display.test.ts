import { describe, expect, it } from "vitest";

import { bodyDisplay, heldBy } from "./body-display.ts";

describe("body display names", () => {
  it("uses the place name for a sole-body place", () => {
    const body = {
      name: "School Board",
      isSoleBody: true,
      jurisdiction: { name: "North Clackamas School District" },
    };
    expect(bodyDisplay(body)).toEqual({
      name: "North Clackamas School District",
      caption: "School Board",
    });
  });

  it("keeps the body name and place caption when a place has several bodies", () => {
    const body = {
      name: "Planning Commission",
      isSoleBody: false,
      jurisdiction: { name: "City of Happy Valley" },
    };
    expect(bodyDisplay(body)).toEqual({
      name: "Planning Commission",
      caption: "City of Happy Valley",
    });
  });
});

it("says who held a meeting without repeating its title", () => {
  const body = {
    name: "City Council",
    jurisdiction: { name: "City of Portland" },
  };
  expect(heldBy("City Council", body)).toBe("City of Portland");
  expect(heldBy("Work Session", body)).toBe("City Council, City of Portland");
});
