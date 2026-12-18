import { describe, expect, test } from "vitest";

import { parseSourceQuery, sourceQueryParams } from "./source-query.ts";

describe("parseSourceQuery", () => {
  test("keeps known filters", () => {
    expect(
      parseSourceQuery({
        q: "  Clackamas ",
        plugin: "boardbook",
        place: "jurisdiction_01m9p2hwsaf1w89wtypbqdrsj0",
        health: ["failing", "off"],
        page: "2",
      }),
    ).toEqual({
      q: "Clackamas",
      plugin: "boardbook",
      place: "jurisdiction_01m9p2hwsaf1w89wtypbqdrsj0",
      health: "failing",
      page: 2,
    });
  });

  test("drops values it doesn't know", () => {
    expect(
      parseSourceQuery({
        plugin: "../etc",
        place: "source_01m9p2hwsaf1w89wtypbqdrsj0",
        health: "great",
        page: "-4",
      }),
    ).toEqual({ q: "", plugin: "", place: "", health: "", page: 1 });
  });
});

test("writes only the filters that are set", () => {
  expect(
    sourceQueryParams({ ...parseSourceQuery(), q: "lake", page: 3 }),
  ).toEqual({ q: "lake", page: "3" });
});
