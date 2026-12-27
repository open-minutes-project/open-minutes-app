import { afterAll, beforeAll, expect, test } from "vitest";

import {
  bodyDirectoryPageSize,
  listBodyDirectory,
  newTypeId,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: (() => Promise<void>) | undefined;

const county = "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe";

interface ExtraPlaces {
  orderingPlace: string;
  paginationDistrict: string;
}

/**
 * Adds places used to test ordering and pagination.
 * @param database The database.
 * @returns The new jurisdiction IDs.
 */
async function addDirectoryPlaces(database: Db): Promise<ExtraPlaces> {
  const orderingPlace = newTypeId("jurisdiction");
  const paginationDistrict = newTypeId("jurisdiction");
  await database
    .insertInto("division")
    .values([
      {
        id: "ocd-division/country:us/state:or/place:ordering_place",
        name: "Ordering Area",
      },
      {
        id: "ocd-division/country:us/state:or/place:pagination_place",
        name: "Pagination Area",
      },
    ])
    .execute();
  await database
    .insertInto("jurisdiction")
    .values([
      {
        id: orderingPlace,
        division_id: "ocd-division/country:us/state:or/place:ordering_place",
        name: "Ordering Place",
        classification: "city",
        time_zone: "America/Los_Angeles",
      },
      {
        id: paginationDistrict,
        division_id: "ocd-division/country:us/state:or/place:pagination_place",
        name: "Pagination District",
        classification: "special_district",
        time_zone: "America/Los_Angeles",
      },
    ])
    .execute();
  return { orderingPlace, paginationDistrict };
}

/**
 * Adds bodies used to test ordering, dissolved filtering and pagination.
 * @param database The database.
 * @param places The jurisdictions added for this test file.
 * @returns Nothing.
 */
async function addDirectoryBodies(
  database: Db,
  places: ExtraPlaces,
): Promise<void> {
  const ordered = ["Zulu Board", "Alpha Board", "Middle Board"].map((name) => ({
    id: newTypeId("body"),
    jurisdiction_id: places.orderingPlace,
    name,
    classification: "board" as const,
  }));
  const paged = Array.from({ length: 31 }, (_, index) => ({
    id: newTypeId("body"),
    jurisdiction_id: places.paginationDistrict,
    name: `Pagination Board ${String(index + 1).padStart(2, "0")}`,
    classification: "board" as const,
  }));
  const bodies = [
    ...ordered,
    {
      id: newTypeId("body"),
      jurisdiction_id: county,
      name: "Former Committee",
      classification: "committee" as const,
      dissolution_date: "2020-06-30",
    },
    ...paged,
  ];
  const chunks = [];
  for (let start = 0; start < bodies.length; start += 10) {
    chunks.push(bodies.slice(start, start + 10));
  }
  await Promise.all(
    chunks.map((values) =>
      database.insertInto("body").values(values).execute(),
    ),
  );
}

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
  const places = await addDirectoryPlaces(db);
  await addDirectoryBodies(db, places);
});

afterAll(async () => {
  await dispose?.();
});

test("orders bodies by current name and returns only displayed fields", async () => {
  const found = await listBodyDirectory(db, { query: "Ordering Place" });

  expect(found.total).toBe(3);
  expect(found.rows.map((row) => row.name)).toEqual([
    "Alpha Board",
    "Middle Board",
    "Zulu Board",
  ]);
  expect(found.rows[0]).toEqual({
    id: expect.any(String),
    name: "Alpha Board",
    classification: "board",
    dissolutionDate: null,
    isSoleBody: false,
    jurisdiction: {
      id: expect.any(String),
      name: "Ordering Place",
    },
    parent: null,
  });
  expect(Object.keys(found.rows[0]!).toSorted()).toEqual([
    "classification",
    "dissolutionDate",
    "id",
    "isSoleBody",
    "jurisdiction",
    "name",
    "parent",
  ]);
});

test("filters by body name, place name, and area name", async () => {
  const body = await listBodyDirectory(db, { query: "urban renewal" });
  expect(body.rows.map((row) => row.name)).toEqual([
    "Urban Renewal Agency Board",
  ]);

  const place = await listBodyDirectory(db, { query: "Happy Valley" });
  expect(place.rows.map((row) => row.name)).toEqual([
    "City Council",
    "Planning Commission",
    "Urban Renewal Agency Board",
  ]);

  const area = await listBodyDirectory(db, { query: "School District 12" });
  expect(area.rows.map((row) => row.name)).toEqual(["School Board"]);
});

test("filters by the state and type of the body's place", async () => {
  const query = "Happy Valley";
  const total = async (filter: { state?: string; kind?: string }) =>
    (await listBodyDirectory(db, { query, ...filter })).total;
  expect(await total({ state: "or" })).toBe(3);
  expect(await total({ state: "wa" })).toBe(0);
  expect(await total({ state: "or", kind: "city" })).toBe(2);
  expect(await total({ kind: "special_district" })).toBe(1);
});

test("requires every search word to match, in any order and case", async () => {
  const found = await listBodyDirectory(db, { query: "PLANNING happy" });
  expect(found.rows.map((row) => row.name)).toEqual(["Planning Commission"]);
  expect((await listBodyDirectory(db, { query: "happy school" })).total).toBe(
    0,
  );
});

test("treats search punctuation as literal text", async () => {
  expect((await listBodyDirectory(db, { query: "%" })).total).toBe(0);
  expect((await listBodyDirectory(db, { query: "_" })).total).toBe(0);
});

test("excludes dissolved bodies by default and can include them", async () => {
  expect(
    (await listBodyDirectory(db, { query: "Former Committee" })).total,
  ).toBe(0);

  const found = await listBodyDirectory(db, {
    query: "Former Committee",
    includeDissolved: true,
  });
  expect(found.total).toBe(1);
  expect(found.rows[0]).toMatchObject({
    name: "Former Committee",
    dissolutionDate: "2020-06-30",
  });
});

test("returns the parent body for a subcommittee", async () => {
  const found = await listBodyDirectory(db, { query: "C4" });
  expect(found.rows.map((row) => row.name)).toEqual([
    "C4 Metro Subcommittee",
    "Clackamas County Coordinating Committee (C4)",
  ]);
  expect(found.rows[0]?.parent).toEqual({
    id: "body_01m9nvzyrnf25txmswqc4cgag2",
    name: "Clackamas County Coordinating Committee (C4)",
  });
});

test("paginates in bounded pages of 25 with a stable total", async () => {
  const first = await listBodyDirectory(db, { query: "Pagination" });
  expect(first.pageSize).toBe(bodyDirectoryPageSize);
  expect(first.total).toBe(31);
  expect(first.rows).toHaveLength(25);
  expect(first.rows[0]?.name).toBe("Pagination Board 01");
  expect(first.rows[24]?.name).toBe("Pagination Board 25");

  const second = await listBodyDirectory(db, {
    query: "Pagination",
    page: 2,
  });
  expect(second.total).toBe(31);
  expect(second.rows.map((row) => row.name)).toEqual([
    "Pagination Board 26",
    "Pagination Board 27",
    "Pagination Board 28",
    "Pagination Board 29",
    "Pagination Board 30",
    "Pagination Board 31",
  ]);

  const empty = await listBodyDirectory(db, {
    query: "Pagination",
    page: 3,
  });
  expect(empty.total).toBe(31);
  expect(empty.rows).toEqual([]);
  expect(empty.page).toBe(3);
});

test("normalizes invalid page numbers to the first page", async () => {
  const found = await listBodyDirectory(db, {
    query: "Pagination",
    page: 0,
  });
  expect(found.page).toBe(1);
  expect(found.rows).toHaveLength(25);
});
