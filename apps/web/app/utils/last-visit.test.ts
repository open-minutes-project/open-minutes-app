import { expect, it } from "vitest";

import { nextVisit } from "./last-visit.ts";

const nine = "2030-01-15T09:00:00.000Z";
const half = "2030-01-15T09:30:00.000Z";
const noon = "2030-01-15T12:00:00.000Z";

it("marks nothing on a first visit", () => {
  expect(nextVisit(null, nine)).toEqual({ since: nine, at: nine });
});

it("marks what came after the last visit", () => {
  const stored = JSON.stringify({ since: nine, at: half });
  expect(nextVisit(stored, noon)).toEqual({ since: half, at: noon });
});

it("keeps the marks when the page is opened again soon", () => {
  const stored = JSON.stringify({ since: nine, at: half });
  const later = "2030-01-15T10:15:00.000Z";
  expect(nextVisit(stored, later)).toEqual({ since: nine, at: later });
});

it.each(["", "null", "{}", '"x"', '{"since":"x","at":"y"}'])(
  "starts over from %s",
  (stored) => {
    expect(nextVisit(stored, noon)).toEqual({ since: noon, at: noon });
  },
);
