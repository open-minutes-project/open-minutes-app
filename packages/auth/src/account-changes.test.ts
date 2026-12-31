/** What a person can change about their own access (ADR 0026). */
import { recoveryCodeState } from "@pma/db";
import { createTestDatabase, type TestDatabase } from "@pma/db/testing";
import { afterEach, beforeEach, expect, test } from "vitest";

import { Visitor } from "./accounts.fixture.ts";
import { cookiesOf } from "./second-factor.fixture.ts";

const address = "reader@example.org";

let testDb: TestDatabase;
let visitor: Visitor;
/**
 * Makes every session look an hour old.
 * @returns Nothing.
 */
async function anHourPasses(): Promise<void> {
  const created = new Date(Date.now() - 3_600_000).toISOString();
  await testDb.db
    .updateTable("auth_session")
    .set({ created_at: created })
    .execute();
}

const accountRow = () =>
  testDb.db.selectFrom("auth_user").selectAll().executeTakeFirstOrThrow();

beforeEach(async () => {
  testDb = await createTestDatabase();
  visitor = new Visitor(testDb.db);
});

afterEach(async () => {
  await testDb.dispose();
});

test("a new code stops the old one and ends other sessions", async () => {
  const { cookie, key } = await visitor.signUp();
  const old = await visitor.makeCode(cookie);
  const other = cookiesOf(await visitor.usePasskey(key));
  const code = await visitor.makeCode(cookie);
  expect(code).not.toBe(old);
  expect((await visitor.useCode(old)).status).toBe(401);
  expect(await visitor.who(other)).toBeNull();
  expect(await visitor.who(cookie)).not.toBeNull();
  expect((await visitor.useCode(code)).status).toBe(200);
});

test("only the current code can be confirmed", async () => {
  const { cookie } = await visitor.signUp();
  const old = await visitor.makeCode(cookie);
  const code = await visitor.makeCode(cookie);
  const confirm = (body: object) =>
    visitor.call("/recovery-code/confirm", cookie, body);
  expect((await confirm({ code: old })).status).toBe(400);
  const { id } = await accountRow();
  expect((await recoveryCodeState(testDb.db, id))?.confirmedAt).toBeNull();
  expect((await confirm({ code })).status).toBe(200);
  expect((await recoveryCodeState(testDb.db, id))?.confirmedAt).not.toBeNull();
});

test("the last passkey stays until a code is saved", async () => {
  const { cookie } = await visitor.signUp();
  const added = await visitor.register({ cookie });
  expect(added.response.status).toBe(200);
  const keys = (await (
    await visitor.call("/passkey/list-user-passkeys", cookie)
  ).json()) as { id: string; name: string }[];
  expect(keys.map((k) => k.name)).toEqual(["Passkey", "Passkey"]);
  const remove = (id = "") =>
    visitor.call("/passkey/delete-passkey", cookie, { id });
  expect((await remove(keys[0]?.id)).status).toBe(200);
  expect((await remove(keys[1]?.id)).status).toBe(409);
  const code = await visitor.makeCode(cookie);
  expect((await remove(keys[1]?.id)).status).toBe(409);
  await visitor.call("/recovery-code/confirm", cookie, { code });
  expect((await remove(keys[1]?.id)).status).toBe(200);
});

test("changing how you sign in takes a recent sign-in", async () => {
  const { cookie, key } = await visitor.signUp();
  await anHourPasses();
  const attempts = await Promise.all([
    visitor.call("/passkey/generate-register-options", cookie),
    visitor.call("/passkey/delete-passkey", cookie, { id: "any" }),
    visitor.call("/recovery-code/create", cookie, {}),
    visitor.call("/account/remove-email", cookie, {}),
    visitor.call("/account/sign-out-everywhere", cookie, {}),
  ]);
  expect(attempts.map((r) => r.status)).toEqual([403, 403, 403, 403, 403]);
  expect((await visitor.call("/passkey/list-user-passkeys", cookie)).ok).toBe(
    true,
  );
  const recent = cookiesOf(await visitor.usePasskey(key));
  const out = await visitor.call("/account/sign-out-everywhere", recent, {});
  expect(out.status).toBe(200);
  expect(await visitor.who(cookie)).toBeNull();
  expect(await visitor.who(recent)).toBeNull();
});

test("adding a passkey can't also start a new session", async () => {
  const { cookie } = await visitor.signUp();
  const refused = await visitor.call("/passkey/verify-registration", cookie, {
    response: {},
    createSession: true,
  });
  expect(refused.status).toBe(400);
});

test("someone with an address can remove it once they have a code", async () => {
  const { cookie } = await visitor.signUp();
  // Accounts made before passkeys have an address (ADR 0012).
  await testDb.db
    .updateTable("auth_user")
    .set({ email: address, email_verified: 1, name: "" })
    .execute();
  const { key, user } = await visitor.register({ cookie });
  expect(user?.name).toBe(address);
  const remove = () => visitor.call("/account/remove-email", cookie, {});
  expect((await remove()).status).toBe(409);
  const code = await visitor.makeCode(cookie);
  await visitor.call("/recovery-code/confirm", cookie, { code });
  expect((await remove()).status).toBe(200);

  const row = await accountRow();
  expect(JSON.stringify(row)).not.toContain(address);
  expect(row.name).toMatch(/ \d{4}$/u);
  const again = await visitor.register({ cookie });
  expect(again.user).toMatchObject({ name: row.name, displayName: row.name });
  expect((await visitor.usePasskey(key!)).status).toBe(200);
  expect((await visitor.useCode(code)).status).toBe(200);
});
