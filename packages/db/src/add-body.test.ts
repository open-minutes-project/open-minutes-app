// cspell:ignore ILCS Shelbyville shelbyville
import type { D1Database } from "@cloudflare/workers-types";
import type { CompiledQuery } from "kysely";
import { afterAll, assert, beforeAll, expect, it } from "vitest";

import type { Db } from "./index.ts";
import { buildAddBody, buildAddJurisdiction } from "./jurisdictions.ts";
import { createTestDatabase } from "./testing.ts";

const context = {
  actor: { id: "admin", role: "admin" },
  now: "2026-12-27T00:00:00Z",
};
const parks = {
  name: "Parks Board",
  classification: "board" as const,
  governing: true,
  url: null,
};

let db: Db;
let d1: D1Database;
let dispose: () => Promise<void>;
let jurisdictionId: string;

/**
 * Runs statements as one batch.
 * @param statements The statements.
 * @returns Nothing.
 */
async function apply(statements: CompiledQuery[]): Promise<void> {
  await d1.batch(
    statements.map((s) =>
      d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
}

beforeAll(async () => {
  ({ db, d1, dispose } = await createTestDatabase());
  await db
    .insertInto("auth_user")
    .values({
      id: "admin",
      name: "Admin",
      email: "admin@example.org",
      role: "admin",
      created_at: context.now,
      updated_at: context.now,
    })
    .execute();
  const place = buildAddJurisdiction(
    db,
    {
      state: "il",
      classification: "city",
      name: "City of Shelbyville",
      divisionId: "ocd-division/country:us/state:il/place:shelbyville",
      timeZone: "America/Chicago",
      url: null,
      bodies: [
        {
          name: "City Council",
          classification: "council",
          governing: true,
          scheme: "legistar:body",
          value: "1",
        },
      ],
    },
    context.now,
  );
  await apply(place.statements);
  ({ jurisdictionId } = place);
});

afterAll(async () => {
  await dispose();
});

it("adds a body with its presumed legal basis and an audit event", async () => {
  const plan = await buildAddBody(db, { ...parks, jurisdictionId }, context);
  assert("id" in plan);
  await apply(plan.statements);
  const basis = await db
    .selectFrom("body as b")
    .innerJoin("body_legal_basis as l", "l.body_id", "b.id")
    .innerJoin("legal_authority as a", "a.id", "l.legal_authority_id")
    .select(["b.name", "b.jurisdiction_id", "a.citation"])
    .where("b.id", "=", plan.id)
    .executeTakeFirst();
  expect(basis).toMatchObject({
    name: "Parks Board",
    jurisdiction_id: jurisdictionId,
    citation: expect.stringContaining("ILCS") as string,
  });
  const event = await db
    .selectFrom("audit_event")
    .select(["action", "actor_id"])
    .where("target_id", "=", plan.id)
    .executeTakeFirst();
  expect(event).toEqual({ action: "body.create", actor_id: "admin" });
});

it("refuses a name the place already has, in any case", async () => {
  const input = { ...parks, name: "city council", jurisdictionId };
  expect(await buildAddBody(db, input, context)).toEqual({
    problem: "duplicate",
  });
});

it("needs a place that exists", async () => {
  const missing = {
    ...parks,
    jurisdictionId: "jurisdiction_00000000000000000000000000",
  };
  expect(await buildAddBody(db, missing, context)).toEqual({
    problem: "no_place",
  });
});
