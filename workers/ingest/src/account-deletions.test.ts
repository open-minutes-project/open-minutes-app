import { expect, test } from "vitest";

import { deleteRestoredAccounts } from "./account-deletions.ts";
import { createHarness } from "./test-harness.ts";

test("accounts a backup brings back are deleted again, and no others", async () => {
  const { db, d1, dispose } = await createHarness();
  const now = "2026-12-30T12:00:00.000Z";
  await db
    .insertInto("auth_user")
    .values(
      ["restored", "someone"].map((id) => ({
        id,
        name: id,
        email: `${id}@example.org`,
        role: "reader",
        created_at: now,
        updated_at: now,
      })),
    )
    .execute();
  await db
    .insertInto("account_deletion")
    .values({ account_id: "restored", deleted_at: now })
    .execute();

  expect(await deleteRestoredAccounts(d1, new Date(now))).toBe(1);
  expect(await deleteRestoredAccounts(d1, new Date(now))).toBe(0);
  const left = await db.selectFrom("auth_user").select("id").execute();
  expect(left.map((u) => u.id)).toEqual(["someone"]);
  await dispose();
});
