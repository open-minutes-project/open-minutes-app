/** Shared in-memory database fixture for admin edit tests. */
import type { CompiledQuery } from "kysely";

import type { Db } from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";
import { newTypeId } from "./typeid.ts";

/** IDs and state shared by the admin edit test suites. */
export interface AdminEditFixture {
  testDb: TestDatabase;
  db: Db;
  admin: { id: string; role: string };
  now: string;
  jurisdictionId: string;
  meetingId: string;
  rootBodyId: string;
  childBodyId: string;
  grandchildBodyId: string;
}

interface FixtureIds {
  adminId: string;
  jurisdictionId: string;
  meetingId: string;
  rootBodyId: string;
  childBodyId: string;
  grandchildBodyId: string;
}

/**
 * Inserts the admin account, a place and its two ancestor divisions.
 * @param db The test database.
 * @param ids The fixture's IDs.
 * @param now The fixture timestamp.
 * @returns Nothing.
 */
async function seedAdminAndPlace(
  db: Db,
  ids: FixtureIds,
  now: string,
): Promise<void> {
  await db
    .insertInto("auth_user")
    .values({
      id: ids.adminId,
      name: "Admin",
      email: "admin-edits@example.org",
      role: "admin",
      created_at: now,
      updated_at: now,
    })
    .execute();
  await db
    .insertInto("jurisdiction")
    .values({
      id: ids.jurisdictionId,
      division_id: "ocd-division/country:us/state:or/county:clackamas",
      name: "Edit Test County",
      classification: "county",
      time_zone: "America/Los_Angeles",
      url: "https://example.org/county",
    })
    .execute();
}

/**
 * Inserts a root, child and grandchild body plus a meeting.
 * @param db The test database.
 * @param ids The fixture's IDs.
 * @returns Nothing.
 */
async function seedBodiesAndMeeting(db: Db, ids: FixtureIds): Promise<void> {
  await db
    .insertInto("body")
    .values([
      {
        id: ids.rootBodyId,
        jurisdiction_id: ids.jurisdictionId,
        name: "Root Board",
        classification: "board",
      },
      {
        id: ids.childBodyId,
        jurisdiction_id: ids.jurisdictionId,
        parent_id: ids.rootBodyId,
        name: "Child Committee",
        classification: "committee",
      },
      {
        id: ids.grandchildBodyId,
        jurisdiction_id: ids.jurisdictionId,
        parent_id: ids.childBodyId,
        name: "Grandchild Subcommittee",
        classification: "subcommittee",
      },
    ])
    .execute();
  await db
    .insertInto("meeting")
    .values({
      id: ids.meetingId,
      title: "Regular Meeting",
      status: "scheduled",
      start_at: "2026-12-03T18:00:00Z",
      time_zone: "America/Los_Angeles",
      location: "City Hall",
    })
    .execute();
}

/**
 * Creates the shared in-memory database and seeds an editable graph.
 * @returns The fixture.
 */
export async function createAdminEditFixture(): Promise<AdminEditFixture> {
  const testDb = await createTestDatabase();
  const now = "2026-12-14T12:00:00.000Z";
  const ids: FixtureIds = {
    adminId: "admin-edits",
    jurisdictionId: newTypeId("jurisdiction"),
    meetingId: newTypeId("meeting"),
    rootBodyId: newTypeId("body"),
    childBodyId: newTypeId("body"),
    grandchildBodyId: newTypeId("body"),
  };
  await seedAdminAndPlace(testDb.db, ids, now);
  await seedBodiesAndMeeting(testDb.db, ids);
  return {
    testDb,
    db: testDb.db,
    admin: { id: ids.adminId, role: "admin" },
    now,
    jurisdictionId: ids.jurisdictionId,
    meetingId: ids.meetingId,
    rootBodyId: ids.rootBodyId,
    childBodyId: ids.childBodyId,
    grandchildBodyId: ids.grandchildBodyId,
  };
}

/**
 * Runs compiled edit statements in one D1 batch, as the web app does.
 * @param testDb The test database.
 * @param statements Compiled queries.
 * @returns Nothing.
 */
export async function runAdminEditStatements(
  testDb: TestDatabase,
  statements: readonly CompiledQuery[],
): Promise<void> {
  await testDb.d1.batch(
    statements.map((statement) =>
      testDb.d1
        .prepare(statement.sql)
        .bind(...(statement.parameters as unknown[])),
    ),
  );
}
