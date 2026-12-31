import { describe, expect, test } from "vitest";

import { checkSourceConfig, listPlugins, plugins } from "./index.ts";

describe("listPlugins", () => {
  test("lists every registered plugin with a settings schema", () => {
    const summaries = listPlugins();
    expect(summaries.map((p) => p.id)).toEqual([...plugins.keys()].toSorted());
    const example = summaries.find((p) => p.id === "example");
    expect(example?.configJsonSchema).toMatchObject({
      type: "object",
      required: ["baseUrl", "timeZone"],
    });
  });
});

describe("checkSourceConfig", () => {
  test("accepts valid settings", () => {
    expect(
      checkSourceConfig("example", {
        baseUrl: "https://example.org/api",
        timeZone: "America/Los_Angeles",
      }),
    ).toMatchObject({ ok: true });
  });

  test("lists each problem with its path", () => {
    expect(
      checkSourceConfig("example", {
        baseUrl: "https://example.org/",
        timeZone: "America/Los_Angeles",
      }),
    ).toEqual({ ok: false, issues: ["baseUrl: no trailing slash"] });
  });

  test("rejects an unknown plugin", () => {
    expect(checkSourceConfig("nope", {})).toEqual({
      ok: false,
      issues: ['no plugin "nope"'],
    });
  });
});
