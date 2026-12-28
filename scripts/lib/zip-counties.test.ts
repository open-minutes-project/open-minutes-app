import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync, gzipSync } from "node:zlib";

import { afterAll, beforeAll, expect, test } from "vitest";

import sources from "../../packages/db/data/sources.json" with { type: "json" };
import { zipCountySql } from "./zip-counties.ts";

const db = new DatabaseSync(":memory:");
let sql = "";

/**
 * Reads a file of the database package.
 * @param path Its path there.
 * @returns The contents.
 */
const file = (path: string) =>
  readFileSync(new URL(`../../packages/db/${path}`, import.meta.url));

/**
 * The counties a ZIP is in.
 * @param zip Five digits.
 * @returns Each county's code and share, largest first.
 */
const counties = (zip: string) =>
  db
    .prepare(
      `SELECT state || county_fips AS county, share FROM zip_county
       WHERE zip = ? ORDER BY share DESC`,
    )
    .all(zip)
    .map((row) => [row.county, row.share]);

beforeAll(() => {
  db.exec(file("migrations/20261228011702_zip_counties.sql").toString());
  sql = zipCountySql(file("data/zip-counties.json.gz"));
  db.exec(sql);
  // Loading again replaces the rows.
  db.exec(sql);
});

afterAll(() => {
  db.close();
});

test("rejects an incomplete snapshot", () => {
  const snapshot = gzipSync(JSON.stringify({ counties: [], rows: [] }));
  expect(() => zipCountySql(snapshot)).toThrow("Incomplete");
});

test("keeps each statement under D1's limit", () => {
  expect(sql.split(";\n").every((s) => Buffer.byteLength(s) < 100_000)).toBe(
    true,
  );
});

test("covers every state, with each ZIP's shares adding up to one", () => {
  expect(
    db
      .prepare(
        "SELECT count(DISTINCT zip) AS zips, count(DISTINCT state) AS states FROM zip_county",
      )
      .get(),
  ).toEqual({ zips: sources.zips.zips, states: 51 });
  expect(
    db
      .prepare(
        "SELECT zip FROM zip_county GROUP BY zip HAVING abs(sum(share) - 1) > 0.001",
      )
      .all(),
  ).toEqual([]);
});

test("splits a ZIP between counties by land", () => {
  expect(counties("97035")).toEqual([
    ["or005", 0.8793],
    ["or051", 0.1003],
    ["or067", 0.0204],
  ]);
});

test("uses the directory's codes for New York City and Connecticut", () => {
  expect(counties("11201")).toEqual([["ny061", 1]]);
  expect(counties("06103")).toEqual([["ct110", 1]]);
  expect(
    db
      .prepare(
        `SELECT count(*) AS n FROM zip_county WHERE (state = 'ct' AND county_fips < '110')
          OR (state = 'ny' AND county_fips IN ('005','047','081','085'))`,
      )
      .get(),
  ).toEqual({ n: 0 });
});

test("names counties the way people write them", () => {
  const name = db.prepare(
    "SELECT name FROM county WHERE state || county_fips = ?",
  );
  expect(
    ["or005", "ny061", "ct110", "va510", "nm013", "dc001"].map(
      (code) => name.get(code)?.name,
    ),
  ).toEqual([
    "Clackamas County",
    "New York City",
    "Capitol Planning Region",
    "City of Alexandria",
    "Doña Ana County",
    "District of Columbia",
  ]);
});

test("uses only counties the government directory has", () => {
  const { rows } = JSON.parse(
    gunzipSync(file("data/governments.json.gz")).toString(),
  ) as { rows: string[][] };
  const listed = new Set(rows.map((row) => `${row[3]}${row[5]}`));
  const { counties: used } = JSON.parse(
    gunzipSync(file("data/zip-counties.json.gz")).toString(),
  ) as { counties: string[][] };
  // Kalawao County, Hawaii has no local government of its own.
  expect(used.map(([code]) => code).filter((c) => !listed.has(c!))).toEqual([
    "15005",
  ]);
});
