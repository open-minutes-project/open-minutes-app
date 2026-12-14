/** Shared database setup for the Background work console tests. */
import type { Db } from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

/** The test database and fixed admin for the console tests. */
export interface BackgroundWorkFixture {
  testDb: TestDatabase;
  db: Db;
  admin: { id: string; role: string };
  now: Date;
  meetingId: string;
}

/**
 * Creates the database and admin account shared by console tests.
 * @returns The fixture.
 */
export async function createBackgroundWorkFixture(): Promise<BackgroundWorkFixture> {
  const testDb = await createTestDatabase();
  const db = testDb.db;
  const admin = { id: "admin-console", role: "admin" };
  const now = new Date("2026-12-14T12:00:00.000Z");
  await db
    .insertInto("auth_user")
    .values({
      id: admin.id,
      name: "Console Admin",
      email: "console@example.org",
      role: admin.role,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    })
    .execute();
  return {
    testDb,
    db,
    admin,
    now,
    meetingId: "meeting_01m9nx1hnafqv8dves3c34zq0m",
  };
}

/**
 * Clears test rows while leaving migrated seed data in place.
 * @param db The database.
 * @returns Nothing.
 */
export async function clearBackgroundWork(db: Db): Promise<void> {
  await db.deleteFrom("transcription_job").execute();
  await db.deleteFrom("job_run").execute();
  await db.deleteFrom("source_alert").execute();
  await db
    .updateTable("source")
    .set({ enabled: 0, last_run_id: null, last_success_run_id: null })
    .execute();
  await db.deleteFrom("import_run").execute();
  await db.deleteFrom("link_check").execute();
}
