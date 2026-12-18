import { describe, expect, test } from "vitest";

import { activityQueryParams, parseActivityQuery } from "./activity-query.ts";

describe("parseActivityQuery", () => {
  test("keeps known filters and drops the rest", () => {
    expect(
      parseActivityQuery({
        kind: "import",
        status: ["problems", "queued"],
        trigger: "manual",
        target: "source_01m9p2hwsaf1w89wtypbqdrsj0",
        since: "24h",
        page: "3",
      }),
    ).toEqual({
      kind: "import",
      status: "problems",
      trigger: "manual",
      target: "source_01m9p2hwsaf1w89wtypbqdrsj0",
      since: "24h",
      page: 3,
    });
    expect(
      parseActivityQuery({
        kind: "backfill",
        status: "lost",
        trigger: "cron",
        target: "'; drop table",
        since: "1y",
        page: "-2",
      }),
    ).toEqual({
      kind: "",
      status: "",
      trigger: "",
      target: "",
      since: "",
      page: 1,
    });
  });

  test("defaults to every run on the first page", () => {
    expect(parseActivityQuery()).toEqual({
      kind: "",
      status: "",
      trigger: "",
      target: "",
      since: "",
      page: 1,
    });
  });
});

describe("activityQueryParams", () => {
  test("writes only the filters that are set", () => {
    expect(
      activityQueryParams({
        kind: "link_check",
        status: "",
        trigger: "",
        target: "",
        since: "7d",
        page: 1,
      }),
    ).toEqual({ kind: "link_check", since: "7d" });
    expect(activityQueryParams({ ...parseActivityQuery(), page: 2 })).toEqual({
      page: "2",
    });
  });
});
