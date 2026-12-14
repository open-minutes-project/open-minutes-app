import { afterAll, beforeAll, expect, test } from "vitest";

import {
  createAdminEditFixture,
  runAdminEditStatements,
  type AdminEditFixture,
} from "./admin-edits.fixture.ts";
import {
  buildAdminJurisdictionEdit,
  changedJurisdictionFields,
  jurisdictionEditValues,
  listFieldProvenance,
  normalizeAdminJurisdictionEdit,
  type EditErrors,
} from "./index.ts";

let fixture: AdminEditFixture;

beforeAll(async () => {
  fixture = await createAdminEditFixture();
});

afterAll(async () => {
  await fixture.testDb.dispose();
});

/**
 * Asserts a jurisdiction form failed and returns its field errors.
 * @param result A normalization result.
 * @returns Its field errors.
 */
function invalidErrors(
  result: ReturnType<typeof normalizeAdminJurisdictionEdit>,
): EditErrors {
  expect(result.ok).toBe(false);
  return (result as { ok: false; errors: EditErrors }).errors;
}

test("jurisdiction forms validate coded values, dates and URLs", () => {
  const errors = invalidErrors(
    normalizeAdminJurisdictionEdit({
      name: "",
      classification: "borough",
      description: "",
      url: "ftp://example.org",
      timeZone: "Not/AZone",
      foundingDate: "2024-13",
      dissolutionDate: "2020",
    }),
  );
  expect(Object.keys(errors)).toEqual(
    expect.arrayContaining([
      "name",
      "classification",
      "url",
      "timeZone",
      "foundingDate",
      "dissolutionDate",
    ]),
  );
  expect(
    normalizeAdminJurisdictionEdit({
      name: "  Edited County ",
      classification: "county",
      description: "  A place  ",
      url: " https://example.org/county ",
      timeZone: "America/Denver",
      foundingDate: "1850",
      dissolutionDate: "",
    }),
  ).toEqual({
    ok: true,
    changes: {
      name: "Edited County",
      classification: "county",
      description: "A place",
      url: "https://example.org/county",
      time_zone: "America/Denver",
      founding_date: "1850",
      dissolution_date: null,
    },
  });
});

test("an admin jurisdiction edit updates, locks and audits fields", async () => {
  const statements = await buildAdminJurisdictionEdit(
    fixture.db,
    fixture.jurisdictionId,
    {
      name: "Renamed County",
      description: "A place",
      time_zone: "America/Denver",
      founding_date: "1850",
    },
    { actor: fixture.admin, now: fixture.now },
  );
  await runAdminEditStatements(fixture.testDb, statements!);
  expect(
    await jurisdictionEditValues(fixture.db, fixture.jurisdictionId),
  ).toMatchObject({
    name: "Renamed County",
    description: "A place",
    time_zone: "America/Denver",
    founding_date: "1850",
  });
  expect(
    (await listFieldProvenance(fixture.db, fixture.jurisdictionId))
      .map((p) => p.field)
      .toSorted(),
  ).toEqual(["description", "founding_date", "name", "time_zone"]);
  const audit = await fixture.db
    .selectFrom("audit_event")
    .select(["field", "before", "after", "actor_id", "actor_role", "at"])
    .where("target_id", "=", fixture.jurisdictionId)
    .execute();
  expect(audit).toHaveLength(4);
  expect(audit).toContainEqual({
    field: "name",
    before: JSON.stringify("Edit Test County"),
    after: JSON.stringify("Renamed County"),
    actor_id: fixture.admin.id,
    actor_role: "admin",
    at: fixture.now,
  });
  expect(audit.every((event) => event.actor_role === "admin")).toBe(true);
});

test("saving no jurisdiction changes returns no statements", async () => {
  const current = await jurisdictionEditValues(
    fixture.db,
    fixture.jurisdictionId,
  );
  expect(changedJurisdictionFields(current!, { name: current!.name })).toEqual(
    [],
  );
  expect(
    await buildAdminJurisdictionEdit(
      fixture.db,
      fixture.jurisdictionId,
      { name: current!.name },
      { actor: fixture.admin, now: fixture.now },
    ),
  ).toEqual([]);
});

test("the jurisdiction builder refuses invalid direct changes", async () => {
  await expect(
    buildAdminJurisdictionEdit(
      fixture.db,
      fixture.jurisdictionId,
      { time_zone: "Not/AZone" },
      { actor: fixture.admin, now: fixture.now },
    ),
  ).rejects.toThrow("valid time zone");
  await expect(
    buildAdminJurisdictionEdit(
      fixture.db,
      fixture.jurisdictionId,
      { url: "example.org" },
      { actor: fixture.admin, now: fixture.now },
    ),
  ).rejects.toThrow("web address");
});
