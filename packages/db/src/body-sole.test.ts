import { afterAll, beforeAll, expect, test } from "vitest";

import { getBody, listBodyDirectory, newTypeId, type Db } from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: (() => Promise<void>) | undefined;

const schoolBoard = "body_01m9nvzyrnf25txmvrys5agerp";
const happyValleyCouncil = "body_01m9nvzyrnf25txmv53yycr8b6";
const hierarchy = newTypeId("jurisdiction");
const former = newTypeId("jurisdiction");
const mixed = newTypeId("jurisdiction");
const hierarchyParent = newTypeId("body");
const hierarchyChild = newTypeId("body");
const formerBody = newTypeId("body");
const mixedCurrent = newTypeId("body");
const mixedFormer = newTypeId("body");

/**
 * Adds places used to test sole-body counting.
 * @param database The test database.
 * @returns Nothing.
 */
async function addSolePlaces(database: Db): Promise<void> {
  await database
    .insertInto("division")
    .values([
      {
        id: "ocd-division/country:us/state:or/place:hierarchy_place",
        name: "Hierarchy Area",
      },
      {
        id: "ocd-division/country:us/state:or/place:former_place",
        name: "Former Area",
      },
      {
        id: "ocd-division/country:us/state:or/place:mixed_place",
        name: "Mixed Area",
      },
    ])
    .execute();
  await database
    .insertInto("jurisdiction")
    .values([
      {
        id: hierarchy,
        division_id: "ocd-division/country:us/state:or/place:hierarchy_place",
        name: "Hierarchy Place",
        classification: "city",
        time_zone: "America/Los_Angeles",
      },
      {
        id: former,
        division_id: "ocd-division/country:us/state:or/place:former_place",
        name: "Former Place",
        classification: "special_district",
        time_zone: "America/Los_Angeles",
      },
      {
        id: mixed,
        division_id: "ocd-division/country:us/state:or/place:mixed_place",
        name: "Mixed Place",
        classification: "special_district",
        time_zone: "America/Los_Angeles",
      },
    ])
    .execute();
}

/**
 * Adds parent, dissolved and mixed-lifecycle bodies.
 * @param database The test database.
 * @returns Nothing.
 */
async function addSoleBodies(database: Db): Promise<void> {
  await database
    .insertInto("body")
    .values([
      {
        id: hierarchyParent,
        jurisdiction_id: hierarchy,
        name: "Hierarchy Board",
        classification: "board",
      },
      {
        id: hierarchyChild,
        jurisdiction_id: hierarchy,
        parent_id: hierarchyParent,
        name: "Hierarchy Subcommittee",
        classification: "subcommittee",
      },
      {
        id: formerBody,
        jurisdiction_id: former,
        name: "Former Sole Board",
        classification: "board",
        dissolution_date: "2020-06-30",
      },
      {
        id: mixedCurrent,
        jurisdiction_id: mixed,
        name: "Current Sole Board",
        classification: "board",
      },
      {
        id: mixedFormer,
        jurisdiction_id: mixed,
        name: "Earlier Board",
        classification: "board",
        dissolution_date: "2019-06-30",
      },
    ])
    .execute();
}

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
  await addSolePlaces(db);
  await addSoleBodies(db);
});

afterAll(async () => {
  await dispose?.();
});

test("directory marks only the sole current body in a place", async () => {
  const school = await listBodyDirectory(db, {
    query: "North Clackamas School District",
  });
  expect(school.rows).toEqual([
    expect.objectContaining({ name: "School Board", isSoleBody: true }),
  ]);

  const happyValley = await listBodyDirectory(db, { query: "Happy Valley" });
  expect(
    happyValley.rows.map(({ name, isSoleBody }) => ({ name, isSoleBody })),
  ).toEqual([
    { name: "City Council", isSoleBody: false },
    { name: "Planning Commission", isSoleBody: false },
    { name: "Urban Renewal Agency Board", isSoleBody: true },
  ]);

  const hierarchyRows = await listBodyDirectory(db, {
    query: "Hierarchy Place",
  });
  expect(
    hierarchyRows.rows.map(({ name, isSoleBody }) => ({ name, isSoleBody })),
  ).toEqual([
    { name: "Hierarchy Board", isSoleBody: false },
    { name: "Hierarchy Subcommittee", isSoleBody: false },
  ]);

  const formerRows = await listBodyDirectory(db, {
    query: "Former Place",
    includeDissolved: true,
  });
  expect(formerRows.rows).toEqual([
    expect.objectContaining({ name: "Former Sole Board", isSoleBody: false }),
  ]);

  const mixedRows = await listBodyDirectory(db, {
    query: "Mixed Place",
    includeDissolved: true,
  });
  expect(
    mixedRows.rows.map(({ name, isSoleBody }) => ({ name, isSoleBody })),
  ).toEqual([
    { name: "Current Sole Board", isSoleBody: true },
    { name: "Earlier Board", isSoleBody: false },
  ]);
});

test("body details use the same sole-body rule", async () => {
  expect((await getBody(db, schoolBoard))?.isSoleBody).toBe(true);
  expect((await getBody(db, happyValleyCouncil))?.isSoleBody).toBe(false);
  expect((await getBody(db, hierarchyParent))?.isSoleBody).toBe(false);
  expect((await getBody(db, hierarchyChild))?.isSoleBody).toBe(false);
  expect((await getBody(db, formerBody))?.isSoleBody).toBe(false);
  expect((await getBody(db, mixedCurrent))?.isSoleBody).toBe(true);
  expect((await getBody(db, mixedFormer))?.isSoleBody).toBe(false);
});
