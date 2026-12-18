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
        parent: "job_01m9p2hwsaf1w89wtypbqdrsj0",
        page: "3",
      }),
    ).toEqual({
      kind: "import",
      status: "problems",
      trigger: "manual",
      target: "source_01m9p2hwsaf1w89wtypbqdrsj0",
      since: "24h",
      parent: "job_01m9p2hwsaf1w89wtypbqdrsj0",
      page: 3,
    });
  });

  test("defaults to every run on the first page", () => {
    expect(parseActivityQuery()).toEqual({
      kind: "",
      status: "",
      trigger: "",
      target: "",
      since: "",
      parent: "",
      page: 1,
    });
  });
});

describe("parseActivityQuery checks each value", () => {
  test("drops values it doesn't know", () => {
    expect(
      parseActivityQuery({
        kind: "reindex",
        status: "lost",
        trigger: "cron",
        target: "'; drop table",
        since: "1y",
        parent: "../admin",
        page: "-2",
      }),
    ).toEqual({
      kind: "",
      status: "",
      trigger: "",
      target: "",
      since: "",
      parent: "",
      page: 1,
    });
  });

  test("accepts the stuck and paused statuses and the new kinds", () => {
    expect(
      parseActivityQuery({ status: "stuck", kind: "wayback" }),
    ).toMatchObject({
      status: "stuck",
      kind: "wayback",
    });
    expect(parseActivityQuery({ status: "paused" }).status).toBe("paused");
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
        parent: "",
        page: 1,
      }),
    ).toEqual({ kind: "link_check", since: "7d" });
    expect(activityQueryParams({ ...parseActivityQuery(), page: 2 })).toEqual({
      page: "2",
    });
  });
});
