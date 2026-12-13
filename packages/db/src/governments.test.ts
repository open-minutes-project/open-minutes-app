// cspell:ignore ILCS Sangamon sangamon
import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildAddGovernment, type GovernmentInput } from "./governments.ts";
import type { Db } from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let d1: D1Database;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, d1, dispose } = await createTestDatabase());
});
afterAll(async () => {
  await dispose();
});

const springfield: GovernmentInput = {
  state: "il",
  classification: "city",
  name: "City of Springfield",
  divisionId: "ocd-division/country:us/state:il/place:springfield",
  timeZone: "America/Chicago",
  url: "https://www.springfield.il.us",
  bodies: [
    {
      name: "City Council",
      classification: "council",
      governing: true,
      scheme: "legistar:body",
      value: "138",
    },
    {
      name: "Plan Commission",
      classification: "commission",
      governing: false,
      scheme: "legistar:body",
      value: "140",
    },
  ],
  source: {
    pluginId: "example",
    name: "Springfield: Legistar",
    config: '{"baseUrl":"https://example.org"}',
  },
};

/**
 * Adds a government, all at once.
 * @param input The government.
 * @returns The new IDs.
 */
async function add(input: GovernmentInput) {
  const plan = buildAddGovernment(db, input, "2026-12-13T00:00:00Z");
  await d1.batch(
    plan.statements.map((s) =>
      d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
  return plan;
}

/**
 * A jurisdiction's bodies with their basis and mapping.
 * @param jurisdictionId The jurisdiction.
 * @returns One row per body.
 */
async function bodiesOf(jurisdictionId: string) {
  return await db
    .selectFrom("body as b")
    .leftJoin("body_legal_basis as l", "l.body_id", "b.id")
    .leftJoin("legal_authority as a", "a.id", "l.legal_authority_id")
    .leftJoin("source_body as s", "s.body_id", "b.id")
    .select(["b.name", "a.citation", "l.verified_at", "s.value", "s.source_id"])
    .where("b.jurisdiction_id", "=", jurisdictionId)
    .orderBy("b.name")
    .execute();
}

describe("adding a government", () => {
  it("adds its place, bodies, source and a presumed basis", async () => {
    const { jurisdictionId, sourceId } = await add(springfield);
    expect(await bodiesOf(jurisdictionId)).toEqual([
      {
        name: "City Council",
        citation: "5 ILCS 120",
        verified_at: null,
        value: "138",
        source_id: sourceId,
      },
      {
        name: "Plan Commission",
        citation: null,
        verified_at: null,
        value: "140",
        source_id: sourceId,
      },
    ]);
    const place = await db
      .selectFrom("division")
      .select(["parent_id", "name"])
      .where("id", "=", springfield.divisionId)
      .executeTakeFirst();
    expect(place).toEqual({
      parent_id: "ocd-division/country:us/state:il",
      name: "City of Springfield",
    });
  });

  it("reuses the state and its act for the next government", async () => {
    await add({
      ...springfield,
      name: "Sangamon County",
      classification: "county",
      divisionId: "ocd-division/country:us/state:il/county:sangamon",
      source: undefined,
    });
    const authorities = await db
      .selectFrom("legal_authority")
      .select("citation")
      .where("division_id", "=", "ocd-division/country:us/state:il")
      .execute();
    expect(authorities).toEqual([{ citation: "5 ILCS 120" }]);
  });
});
