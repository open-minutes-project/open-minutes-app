import { afterAll, beforeAll, expect, test } from "vitest";

import {
  confirmRecoveryCode,
  purgeSignInLeftovers,
  replaceRecoveryCode,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

const now = new Date("2026-12-30T12:00:00.000Z");

let testDb: TestDatabase;

/**
 * A time before now.
 * @param hours How long before.
 * @returns ISO 8601.
 */
function ago(hours: number): string {
  return new Date(now.getTime() - hours * 3_600_000).toISOString();
}

/**
 * Adds an account.
 * @param id Its ID, also used in its address.
 * @param hours How long ago it was created.
 * @param domain Its address's domain.
 * @returns Nothing.
 */
async function addAccount(
  id: string,
  hours = 30,
  domain = "account.placeholder.invalid",
): Promise<void> {
  const at = ago(hours);
  await testDb.db
    .insertInto("auth_user")
    .values({
      id,
      name: id,
      email: `${id}@${domain}`,
      role: "reader",
      created_at: at,
      updated_at: at,
    } as never)
    .execute();
}

beforeAll(async () => {
  testDb = await createTestDatabase();
});

afterAll(async () => {
  await testDb.dispose();
});

test("only accounts nobody could have used are deleted", async () => {
  const { db } = testDb;
  await Promise.all([
    addAccount("abandoned"),
    addAccount("unsaved"),
    addAccount("new", 23),
    addAccount("emailed", 30, "example.org"),
    addAccount("passkey"),
    addAccount("saved"),
    addAccount("replaced"),
  ]);
  await db
    .insertInto("auth_passkey")
    .values({
      id: "key",
      user_id: "passkey",
      public_key: "k",
      credential_id: "c",
      counter: 0,
      device_type: "singleDevice",
      backed_up: 0,
    } as never)
    .execute();
  await replaceRecoveryCode(db, "unsaved", "a", ago(30));
  await replaceRecoveryCode(db, "saved", "b", ago(30));
  await confirmRecoveryCode(db, "saved", "b", ago(29));
  // Someone who made a new code and closed the page still has an account.
  await replaceRecoveryCode(db, "replaced", "c", ago(30));
  await confirmRecoveryCode(db, "replaced", "c", ago(29));
  await replaceRecoveryCode(db, "replaced", "d", ago(1));

  await purgeSignInLeftovers(db, now);
  const left = await db.selectFrom("auth_user").select("id").execute();
  expect(left.map((u) => u.id).toSorted()).toEqual([
    "emailed",
    "new",
    "passkey",
    "replaced",
    "saved",
  ]);
});

test("rate limits go once they're over", async () => {
  const { db } = testDb;
  await db
    .insertInto("auth_rate_limit")
    .values([
      {
        id: "1",
        key: "old",
        count: 1,
        last_request: now.getTime() - 3_700_000,
      },
      { id: "2", key: "new", count: 1, last_request: now.getTime() - 60_000 },
    ])
    .execute();
  await db
    .insertInto("rate_counter")
    .values([
      { key: "sign-up:old", window_start: ago(2), count: 1 },
      { key: "sign-up:new", window_start: ago(0.5), count: 1 },
      { key: "report:old", window_start: ago(25), count: 1 },
      { key: "report:new", window_start: ago(2), count: 1 },
    ])
    .execute();

  await purgeSignInLeftovers(db, now);
  const keys = async (table: "auth_rate_limit" | "rate_counter") =>
    (await db.selectFrom(table).select("key").execute())
      .map((r) => r.key)
      .toSorted();
  expect(await keys("auth_rate_limit")).toEqual(["new"]);
  expect(await keys("rate_counter")).toEqual(["report:new", "sign-up:new"]);
});

test("sessions and links go once they're over", async () => {
  const { db } = testDb;
  const session = { user_id: "saved", created_at: ago(9), updated_at: ago(9) };
  await db
    .insertInto("auth_session")
    .values([
      { ...session, id: "1", token: "old", expires_at: ago(1) },
      { ...session, id: "2", token: "new", expires_at: ago(-1) },
    ] as never)
    .execute();
  const link = { value: "{}", created_at: ago(9), updated_at: ago(9) };
  await db
    .insertInto("auth_verification")
    .values([
      { ...link, id: "1", identifier: "old", expires_at: ago(1) },
      { ...link, id: "2", identifier: "new", expires_at: ago(-1) },
    ])
    .execute();

  await purgeSignInLeftovers(db, now);
  const sessions = await db
    .selectFrom("auth_session")
    .select("token")
    .execute();
  expect(sessions).toEqual([{ token: "new" }]);
  const links = await db
    .selectFrom("auth_verification")
    .select("identifier")
    .execute();
  expect(links).toEqual([{ identifier: "new" }]);
});
