import { afterAll, beforeAll, expect, test } from "vitest";

import {
  createAdminEditFixture,
  runAdminEditStatements,
  type AdminEditFixture,
} from "./admin-edits.fixture.ts";
import {
  bodyEditValues,
  bodyParentError,
  buildAdminBodyEdit,
  changedBodyFields,
  listBodyParentOptions,
  listFieldProvenance,
  normalizeAdminBodyEdit,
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
 * Asserts a body form failed and returns its field errors.
 * @param result A normalization result.
 * @returns Its field errors.
 */
function invalidErrors(
  result: ReturnType<typeof normalizeAdminBodyEdit>,
): EditErrors {
  expect(result.ok).toBe(false);
  return (result as { ok: false; errors: EditErrors }).errors;
}

test("body forms trim values and require valid names, types and URLs", () => {
  const invalid = invalidErrors(
    normalizeAdminBodyEdit({
      name: "",
      classification: "club",
      description: "",
      url: "not a url",
      foundingDate: "2020",
      dissolutionDate: "2019-12",
      parentId: "not-a-body",
    }),
  );
  expect(Object.keys(invalid)).toEqual(
    expect.arrayContaining([
      "name",
      "classification",
      "url",
      "dissolutionDate",
      "parentId",
    ]),
  );
  expect(
    normalizeAdminBodyEdit({
      name: "  Valid Body  ",
      classification: "committee",
      description: "   ",
      url: " https://example.org/body ",
      foundingDate: "2020-06",
      dissolutionDate: "2024-06-15",
      parentId: "",
    }),
  ).toEqual({
    ok: true,
    changes: {
      name: "Valid Body",
      classification: "committee",
      description: null,
      url: "https://example.org/body",
      founding_date: "2020-06",
      dissolution_date: "2024-06-15",
      parent_id: null,
    },
  });
});

test("a body cannot choose itself or a descendant as its parent", async () => {
  expect(
    await bodyParentError(fixture.db, fixture.rootBodyId, fixture.rootBodyId),
  ).toMatch(/own parent/u);
  expect(
    await bodyParentError(
      fixture.db,
      fixture.rootBodyId,
      fixture.grandchildBodyId,
    ),
  ).toMatch(/descendants/u);
  const options = await listBodyParentOptions(fixture.db, fixture.rootBodyId);
  expect(options.map((option) => option.id)).not.toContain(fixture.rootBodyId);
  expect(options.map((option) => option.id)).not.toContain(fixture.childBodyId);
  expect(options.map((option) => option.id)).not.toContain(
    fixture.grandchildBodyId,
  );
});

test("an admin body edit updates, locks and audits changed fields", async () => {
  const statements = await buildAdminBodyEdit(
    fixture.db,
    fixture.rootBodyId,
    {
      name: "Renamed Board",
      classification: "commission",
      description: "Changed",
      url: "https://example.org/board",
      founding_date: "2001",
    },
    { actor: fixture.admin, now: fixture.now },
  );
  await runAdminEditStatements(fixture.testDb, statements!);
  expect(await bodyEditValues(fixture.db, fixture.rootBodyId)).toMatchObject({
    name: "Renamed Board",
    classification: "commission",
    description: "Changed",
    url: "https://example.org/board",
    founding_date: "2001",
  });
  expect(
    (await listFieldProvenance(fixture.db, fixture.rootBodyId))
      .map((p) => p.field)
      .toSorted(),
  ).toEqual(["classification", "description", "founding_date", "name", "url"]);
  const audit = await fixture.db
    .selectFrom("audit_event")
    .select(["field", "before", "after", "actor_id", "at"])
    .where("target_id", "=", fixture.rootBodyId)
    .execute();
  expect(audit).toHaveLength(5);
  expect(audit).toContainEqual({
    field: "name",
    before: JSON.stringify("Root Board"),
    after: JSON.stringify("Renamed Board"),
    actor_id: fixture.admin.id,
    at: fixture.now,
  });
  expect(audit.every((event) => event.actor_id === fixture.admin.id)).toBe(
    true,
  );
});

test("saving no body changes creates no statements or events", async () => {
  const current = await bodyEditValues(fixture.db, fixture.rootBodyId);
  expect(changedBodyFields(current!, { name: current!.name })).toEqual([]);
  const auditBefore = await fixture.db
    .selectFrom("audit_event")
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow();
  expect(
    await buildAdminBodyEdit(
      fixture.db,
      fixture.rootBodyId,
      { name: current!.name },
      { actor: fixture.admin, now: fixture.now },
    ),
  ).toEqual([]);
  const auditAfter = await fixture.db
    .selectFrom("audit_event")
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow();
  expect(Number(auditAfter.count)).toBe(Number(auditBefore.count));
});

test("the body builder refuses cycles and invalid direct values", async () => {
  await expect(
    buildAdminBodyEdit(
      fixture.db,
      fixture.rootBodyId,
      { parent_id: fixture.grandchildBodyId },
      { actor: fixture.admin, now: fixture.now },
    ),
  ).rejects.toThrow(/descendants/u);
  await expect(
    buildAdminBodyEdit(
      fixture.db,
      fixture.childBodyId,
      { url: "ftp://example.org" },
      { actor: fixture.admin, now: fixture.now },
    ),
  ).rejects.toThrow("web address");
});
