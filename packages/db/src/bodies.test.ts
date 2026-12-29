import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  getBody,
  getJurisdiction,
  listJurisdictions,
  slugify,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const c4 = "body_01m9nvzyrnf25txmswqc4cgag2";
const c4Metro = "body_01m9nvzyrnf25txmt2sdg2fxjy";
const county = "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe";

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

describe("seed data", () => {
  test("has the seeded jurisdictions", async () => {
    const names = (await listJurisdictions(db)).map((j) => j.name);
    // Each seeding migration adds places, so check for them, not the order.
    expect(names).toEqual(
      expect.arrayContaining([
        "Beaverton School District",
        "Clackamas County",
        "Housing Authority of Clackamas County",
        "North Clackamas Parks and Recreation District",
        "Water Environment Services",
        "City of Happy Valley",
        "Happy Valley Urban Renewal Agency",
        "Metro",
        "North Clackamas School District",
        "City of Oregon City",
        "City of Portland",
        "Portland Public Schools",
        "City of Vancouver",
        "City of Wilsonville",
        "Multnomah County",
        "City of Gresham",
        "Gresham Redevelopment Commission",
      ]),
    );
  });
});

describe("listJurisdictions", () => {
  test("counts bodies and names the division and state", async () => {
    const found = (await listJurisdictions(db)).find(
      (j) => j.name === "Clackamas County",
    );
    expect(found).toMatchObject({
      classification: "county",
      divisionId: "ocd-division/country:us/state:or/county:clackamas",
      divisionName: "Clackamas County",
      state: "or",
      bodyCount: 3,
    });
  });
});

describe("getJurisdiction", () => {
  test("lists its bodies, including subcommittees", async () => {
    const j = await getJurisdiction(db, county);
    expect(j?.division.censusGeoid).toBe("41005");
    expect(j?.bodies.map((b) => b.name)).toEqual([
      "Board of County Commissioners",
      "C4 Metro Subcommittee",
      "Clackamas County Coordinating Committee (C4)",
    ]);
    expect(j?.bodies.find((b) => b.id === c4Metro)?.parentId).toBe(c4);
  });

  test("returns undefined for unknown or malformed IDs", async () => {
    expect(
      await getJurisdiction(db, "jurisdiction_00000000000000000000000000"),
    ).toBeUndefined();
    expect(await getJurisdiction(db, bcc)).toBeUndefined();
    expect(await getJurisdiction(db, "clackamas")).toBeUndefined();
  });
});

describe("getBody", () => {
  test("names the body whose members meet as it", async () => {
    const housingAuthority = "body_01m9nvzyrnf25txmtaj79548ze";
    expect((await getBody(db, housingAuthority))?.membersFrom).toEqual({
      id: bcc,
      name: "Board of County Commissioners",
    });
    expect((await getBody(db, bcc))?.membersFrom).toBeNull();
  });

  test("joins jurisdiction, parent and subcommittees", async () => {
    const body = await getBody(db, c4Metro);
    expect(body?.jurisdiction).toEqual({
      id: county,
      name: "Clackamas County",
    });
    expect(body?.parent).toEqual({
      id: c4,
      name: "Clackamas County Coordinating Committee (C4)",
    });
    expect((await getBody(db, c4))?.subcommittees).toEqual([
      { id: c4Metro, name: "C4 Metro Subcommittee" },
    ]);
  });
});

const oldBody = "body_01m9p0000000000000000000a1";
const newBody = "body_01m9p0000000000000000000a2";

/**
 * Adds a dissolved committee merged into a renamed one.
 * @returns Nothing.
 */
async function insertMergedBodies(): Promise<void> {
  await db
    .insertInto("body")
    .values([
      {
        id: oldBody,
        jurisdiction_id: county,
        name: "Old Committee",
        classification: "committee",
        dissolution_date: "2020-06-30",
      },
      {
        id: newBody,
        jurisdiction_id: county,
        name: "New Committee",
        classification: "committee",
        founding_date: "2020-07-01",
      },
    ])
    .execute();
  await db
    .insertInto("body_relation")
    .values({
      body_id: oldBody,
      kind: "merged_into",
      other_body_id: newBody,
      date: "2020-07-01",
    })
    .execute();
  await db
    .insertInto("body_other_name")
    .values({ body_id: newBody, name: "Interim Committee", end_date: "2021" })
    .execute();
}

describe("body lifecycle", () => {
  beforeAll(insertMergedBodies);

  test("a dissolved body links the body it merged into", async () => {
    const body = await getBody(db, oldBody);
    expect(body?.dissolutionDate).toBe("2020-06-30");
    expect(body?.relations).toEqual([
      {
        kind: "merged_into",
        direction: "to",
        body: { id: newBody, name: "New Committee" },
        date: "2020-07-01",
      },
    ]);
  });

  test("the surviving body shows the merge and its earlier name", async () => {
    const body = await getBody(db, newBody);
    expect(body?.relations[0]).toMatchObject({
      direction: "from",
      body: { id: oldBody },
    });
    expect(body?.otherNames).toEqual([
      {
        name: "Interim Committee",
        startDate: null,
        endDate: "2021",
        note: null,
      },
    ]);
  });
});

describe("constraints", () => {
  test("rejects extras that aren't a JSON object", async () => {
    await expect(
      db
        .updateTable("body")
        .set({ extras: "[1]" })
        .where("id", "=", bcc)
        .execute(),
    ).rejects.toThrow(/CHECK/u);
  });

  test("rejects a body in an unknown jurisdiction", async () => {
    await expect(
      db
        .insertInto("body")
        .values({
          id: "body_01m9p0000000000000000000b1",
          jurisdiction_id: "jurisdiction_00000000000000000000000000",
          name: "Nobody",
          classification: "board",
        })
        .execute(),
    ).rejects.toThrow(/FOREIGN KEY/u);
  });

  test("rejects IDs with the wrong prefix", async () => {
    await expect(
      db
        .insertInto("body")
        .values({
          id: "meeting_01m9p0000000000000000000b2",
          jurisdiction_id: county,
          name: "Wrong",
          classification: "board",
        })
        .execute(),
    ).rejects.toThrow(/CHECK/u);
  });
});

describe("slugify", () => {
  test.each([
    [
      "Clackamas County Coordinating Committee (C4)",
      "clackamas-county-coordinating-committee-c4",
    ],
    ["Parks & Recreation", "parks-and-recreation"],
    ["Café Board", "cafe-board"],
    ["  City Council  ", "city-council"],
  ])("%j → %j", (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });
});
