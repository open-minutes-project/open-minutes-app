import { createTestDatabase, type TestDatabase } from "@pma/db/testing";
import { parseConfig } from "@pma/source-sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { plugins } from "./plugins.ts";
import { sourceRange } from "./run-record.ts";

describe("the seeded sources", () => {
  let t: TestDatabase;
  beforeAll(async () => {
    t = await createTestDatabase();
  });
  afterAll(async () => {
    await t.dispose();
  });

  it("each name a bundled plugin and pass its config schema", async () => {
    const sources = await t.db
      .selectFrom("source")
      .select(["name", "plugin_id", "config"])
      .execute();
    expect(sources.length).toBeGreaterThan(0);
    const invalid = sources.filter((s) => {
      const plugin = plugins.get(s.plugin_id);
      try {
        parseConfig(plugin!, JSON.parse(s.config));
        return false;
      } catch {
        return true;
      }
    });
    expect(invalid.map((s) => s.name)).toStrictEqual([]);
  });

  it("each map at least one body", async () => {
    const unmapped = await t.db
      .selectFrom("source as s")
      .leftJoin("source_body as sb", "sb.source_id", "s.id")
      .select("s.name")
      .where("sb.body_id", "is", null)
      .execute();
    expect(unmapped).toStrictEqual([]);
  });
});

const now = new Date("2026-12-12T20:00:00Z");
const base = {
  lookback_days: 30,
  lookahead_days: 60,
  earliest_date: null,
  latest_date: null,
  last_success_run_id: "import_run_x",
};

describe("sourceRange, later runs", () => {
  it("uses the lookback and lookahead", () => {
    expect(sourceRange(base, now)).toStrictEqual({
      from: "2026-11-12",
      to: "2027-02-10",
    });
  });
});

describe("sourceRange, first runs", () => {
  it("backfills from the earliest date on a first run", () => {
    expect(
      sourceRange(
        Object.assign({}, base, {
          earliest_date: "2025-01-01",
          last_success_run_id: null,
        }),
        now,
      ),
    ).toStrictEqual({ from: "2025-01-01", to: "2027-02-10" });
  });
});

describe("sourceRange, limits", () => {
  it("never lists before the earliest date", () => {
    expect(
      sourceRange(
        Object.assign({}, base, { earliest_date: "2026-12-01" }),
        now,
      ),
    ).toStrictEqual({ from: "2026-12-01", to: "2027-02-10" });
  });

  it("lists nothing once past the latest date", () => {
    expect(
      sourceRange(Object.assign({}, base, { latest_date: "2025-07-31" }), now),
    ).toBeUndefined();
  });

  it("caps a backfill at the latest date", () => {
    expect(
      sourceRange(
        Object.assign({}, base, {
          earliest_date: "2024-01-01",
          latest_date: "2025-07-31",
          last_success_run_id: null,
        }),
        now,
      ),
    ).toStrictEqual({ from: "2024-01-01", to: "2025-07-31" });
  });
});
