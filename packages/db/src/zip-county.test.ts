import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";

import { directoryWords } from "./directory-text.ts";
import { findNearby } from "./nearby.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;

const clackamas = "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe";
const happyValley = "jurisdiction_01m9nvzyrnf25txmrzxhw4x8wk";

const listings = [
  ["173610", "COUNTY OF CLACKAMAS", "county", "or", "005", clackamas],
  ["133206", "CITY OF HAPPY VALLEY", "city", "or", "005", happyValley],
  // A county that shares its name with a community in another one.
  ["100001", "COUNTY OF BORING", "county", "or", "039", null],
  ["194805", "CITY OF NEW YORK", "city", "ny", "061", null],
] as const;

const counties = [
  ["or", "005", "Clackamas County"],
  ["or", "051", "Multnomah County"],
  ["or", "067", "Washington County"],
  ["or", "065", "Wasco County"],
  ["wa", "005", "Benton County"],
  ["ny", "061", "New York City"],
] as const;

const shares = [
  ["97035", "or", "067", 0.02],
  ["97035", "or", "005", 0.875],
  ["97035", "or", "051", 0.1],
  ["97035", "or", "065", 0.005],
  ["97009", "or", "005", 1],
  ["99999", "or", "005", 0.6],
  ["99999", "wa", "005", 0.4],
  ["11201", "ny", "061", 1],
] as const;

beforeAll(async () => {
  testDb = await createTestDatabase();
  const { db } = testDb;
  await db
    .insertInto("jurisdiction_directory")
    .values(
      listings.map(([census_id, name, kind, state, fips, local]) => ({
        census_id,
        name,
        kind,
        state,
        county_area: fips === "005" ? "CLACKAMAS" : "OTHER",
        county_fips: fips,
        jurisdiction_id: local,
        active: 1,
        release: 2026,
        words: directoryWords(name),
      })),
    )
    .execute();
  await sql`INSERT INTO directory_search(directory_search) VALUES('rebuild')`.execute(
    db,
  );
  await db
    .insertInto("county")
    .values(
      counties.map(([state, county_fips, name]) => ({
        state,
        county_fips,
        name,
      })),
    )
    .execute();
  await db
    .insertInto("zip_county")
    .values(
      shares.map(([zip, state, county_fips, share]) => ({
        zip,
        state,
        county_fips,
        share,
      })),
    )
    .execute();
});

afterAll(async () => {
  await testDb.dispose();
});

/**
 * Looks around a picked ZIP.
 * @param zip Five digits.
 * @param state The state it was picked with.
 * @param county A county switched to.
 * @returns What's nearby.
 */
const nearZip = (zip: string, state = "or", county: string | null = null) =>
  findNearby(testDb.db, { state, city: null, zip, county });

test("a ZIP shows its largest county and lists the others by size", async () => {
  const near = await nearZip("97035");
  expect(near).toMatchObject({ scope: "local", cityFound: true });
  expect(near.county).toEqual({
    state: "or",
    fips: "005",
    name: "Clackamas County",
    largest: true,
    // Wasco County has too little of it to list.
    others: [
      { state: "or", fips: "051", name: "Multnomah County" },
      { state: "or", fips: "067", name: "Washington County" },
    ],
  });
  const names = near.places.map((p) => p.name);
  expect(names).toContain("Clackamas County");
  // Placed by its division, having no listing here.
  expect(names).toContain("North Clackamas School District");
  expect(names).not.toContain("Multnomah County");
});

test("another of the ZIP's counties can be shown instead", async () => {
  const near = await nearZip("97035", "or", "051");
  expect(near.county).toMatchObject({
    name: "Multnomah County",
    largest: false,
    others: [{ name: "Clackamas County" }, { name: "Washington County" }],
  });
  expect(near.places.map((p) => p.id)).not.toContain(clackamas);
  // One it isn't in is ignored.
  expect((await nearZip("97035", "or", "039")).county?.fips).toBe("005");
});

test("a guess's ZIP places a city that isn't listed, or is named for another county", async () => {
  const guess = { state: "or", city: "Boring", zip: "97009" };
  const near = await findNearby(testDb.db, guess);
  expect(near.scope).toBe("local");
  expect(near.county?.name).toBe("Clackamas County");
  expect(near.places.map((p) => p.id)).toContain(clackamas);
});

test("a guess's city still comes first", async () => {
  const guess = { state: "or", city: "Happy Valley", zip: "97009" };
  const near = await findNearby(testDb.db, guess);
  expect(near.places[0]?.id).toBe(happyValley);
});

test("an unknown ZIP falls back to the city, then the state", async () => {
  const { db } = testDb;
  const city = { state: "or", city: "Happy Valley" };
  expect(await findNearby(db, { ...city, zip: "00000" })).toEqual(
    await findNearby(db, city),
  );
  expect(await nearZip("00000")).toMatchObject({
    scope: "state",
    state: "or",
    county: null,
    cityFound: false,
  });
});

test("a ZIP decides the state, and can cross into another", async () => {
  const near = await nearZip("99999", "tx");
  expect(near).toMatchObject({
    state: "or",
    county: { fips: "005", others: [{ state: "wa", name: "Benton County" }] },
  });
  // Both counties have the same code.
  const across = await nearZip("99999", "wa", "005");
  expect(across).toMatchObject({
    state: "wa",
    county: { name: "Benton County", largest: false },
  });
  expect(across.places.map((p) => p.id)).not.toContain(clackamas);
});

test("a Brooklyn ZIP is in New York City", async () => {
  const near = await nearZip("11201", "ny");
  expect(near).toMatchObject({
    state: "ny",
    cityFound: true,
    county: { name: "New York City", others: [] },
  });
});
