import { describe, expect, it } from "vitest";

import { bodyDisplay, heldBy, titleBesideBody } from "./body-display.ts";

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
  expect(heldBy("City Council · 9:30 AM", body)).toBe("City of Portland");
  expect(heldBy("Work Session", body)).toBe("City Council, City of Portland");
});

it("leaves the body's name out of a title shown beside it", () => {
  const council = "City Council";
  expect(titleBesideBody(council, council)).toBe("");
  expect(titleBesideBody("City Council · 9:30 AM", council)).toBe("9:30 AM");
  expect(titleBesideBody("City Council Retreat", council)).toBe(
    "City Council Retreat",
  );
  expect(titleBesideBody(council, null)).toBe(council);
});
