/** Creating an account without an email address, and signing in to it. */
import { recoveryCodeState } from "@pma/db";
import {
  createTestDatabase,
  splitStatements,
  type TestDatabase,
} from "@pma/db/testing";
import { afterEach, beforeEach, expect, test } from "vitest";

import { Visitor } from "./accounts.fixture.ts";
import { adminSql } from "./admin-sql.ts";
import { cookiesOf } from "./second-factor.fixture.ts";

let testDb: TestDatabase;
let visitor: Visitor;

/**
 * Changes the only account in the database.
 * @param change The columns to set.
 * @returns Nothing.
 */
async function changeAccount(
  change: Partial<{
    role: string;
    suspended_at: string;
    two_factor_enabled: number;
  }>,
): Promise<void> {
  await testDb.db.updateTable("auth_user").set(change).execute();
}

const accounts = () =>
  testDb.db.selectFrom("auth_user").selectAll().orderBy("email").execute();

beforeEach(async () => {
  testDb = await createTestDatabase();
  visitor = new Visitor(testDb.db);
});

afterEach(async () => {
  await testDb.dispose();
});

test("a passkey creates a reader with a random name and no address", async () => {
  const { cookie, key, name } = await visitor.signUp();
  expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ \d{4}$/u);
  const found = await visitor.who(cookie);
  expect(found?.user).toMatchObject({
    name,
    role: "reader",
    email: expect.stringMatching(/\.placeholder\.invalid$/u),
  });
  expect(found?.session.mfaVerifiedAt).toBeFalsy();

  const again = await visitor.usePasskey(key);
  expect(again.status).toBe(200);
  expect((await visitor.who(cookiesOf(again)))?.user.id).toBe(found?.user.id);
  expect(await accounts()).toHaveLength(1);
});

test("sessions keep no address or browser, except an admin's", async () => {
  await visitor.signUp();
  const kept = () =>
    testDb.db
      .selectFrom("auth_session")
      .select(["ip_address", "user_agent"])
      .execute();
  expect(await kept()).toEqual([{ ip_address: null, user_agent: null }]);

  const account = {
    email: "a@example.org",
    name: "A",
    password: "x".repeat(12),
  };
  await testDb.d1.batch(
    splitStatements(await adminSql(account)).map((s) => testDb.d1.prepare(s)),
  );
  await visitor.call("/sign-in/email", "", account);
  expect(await kept()).toContainEqual({
    ip_address: expect.stringContaining("192.0.2."),
    user_agent: "Test Browser",
  });
});

test("without a ticket, or with a used or expired one, nothing is created", async () => {
  const used = await visitor.ticket();
  expect((await visitor.register({ ticket: used })).response.status).toBe(200);
  const old = await visitor.ticket(new Date(Date.now() - 6 * 60_000));
  for (const ticket of [used, old, "made-up"]) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time is clearer
    const refused = await visitor.register({ ticket });
    expect(refused.response.status).toBe(403);
    // oxlint-disable-next-line no-await-in-loop -- as above
    const code = await visitor.call("/sign-up/recovery-code", "", { ticket });
    expect(code.status).toBe(403);
  }
  expect((await visitor.register({})).response.ok).toBe(false);
  expect(await accounts()).toHaveLength(1);
});

test("one ticket never creates two accounts", async () => {
  const ticket = await visitor.ticket();
  const both = await Promise.all([
    visitor.register({ ticket }),
    visitor.register({ ticket }),
  ]);
  expect(both.filter((r) => r.response.ok)).toHaveLength(1);
  expect(await accounts()).toHaveLength(1);
});

test("while sign-ups are closed, a ticket is no use but accounts still work", async () => {
  const { key } = await visitor.signUp();
  const closed = new Visitor(testDb.db, { signUpsOpen: false });
  const ticket = await closed.ticket();
  expect((await closed.register({ ticket })).response.status).toBe(401);
  const code = await closed.call("/sign-up/recovery-code", "", { ticket });
  expect(code.status).toBe(403);
  expect((await closed.usePasskey(key)).status).toBe(200);
});

test("an account with only a code signs in by entering it", async () => {
  const made = await visitor.call("/sign-up/recovery-code", "", {
    ticket: await visitor.ticket(),
  });
  expect(made.headers.getSetCookie()).toEqual([]);
  expect(made.headers.get("cache-control")).toBe("no-store");
  const { code } = (await made.json()) as { code: string };
  expect(code).toMatch(/^(?:[0-9A-HJKMNP-TV-Z]{5}-){4}[0-9A-HJKMNP-TV-Z]{5}$/u);
  const [account] = await accounts();
  const state = () => recoveryCodeState(testDb.db, account!.id);
  expect((await state())?.confirmedAt).toBeNull();

  const typed = ` ${code.toLowerCase().replaceAll("-", " ")} `;
  const first = await visitor.useCode(typed);
  expect(first.status).toBe(200);
  expect((await visitor.who(cookiesOf(first)))?.user.id).toBe(account?.id);
  expect((await state())?.confirmedAt).not.toBeNull();
  expect((await visitor.useCode(code)).status).toBe(200);

  const stored = await testDb.db
    .selectFrom("auth_recovery_code")
    .selectAll()
    .execute();
  expect(JSON.stringify(stored)).not.toContain(code.replaceAll("-", ""));
});

test.each([
  ["a reader", { role: "reader" }],
  ["a contributor", { role: "contributor" }],
])("%s signs in with a passkey and with a code", async (_who, change) => {
  const { cookie, key } = await visitor.signUp();
  const code = await visitor.makeCode(cookie);
  await changeAccount(change);
  expect((await visitor.usePasskey(key)).status).toBe(200);
  expect((await visitor.useCode(code)).status).toBe(200);
});

test.each([
  ["someone suspended", { suspended_at: "2026-12-30T00:00:00Z" }, false],
  ["an admin without a second factor", { role: "admin" }, false],
  ["an admin", { role: "admin", two_factor_enabled: 1 }, true],
])("%s can't sign in with a code", async (_who, change, passkeyWorks) => {
  const { cookie, key } = await visitor.signUp();
  const code = await visitor.makeCode(cookie);
  await changeAccount(change);
  expect((await visitor.usePasskey(key)).ok).toBe(passkeyWorks);
  const refused = await visitor.useCode(code);
  const unknown = await visitor.useCode("0".repeat(25));
  expect(refused.status).toBe(401);
  expect(await refused.text()).toBe(await unknown.text());
});

test("a reader made an admin from the command line loses their old ways in", async () => {
  const { cookie, key } = await visitor.signUp();
  const code = await visitor.makeCode(cookie);
  const [account] = await accounts();
  const sql = await adminSql({
    email: account!.email,
    name: "Owner",
    password: "a long enough password",
  });
  await testDb.d1.batch(splitStatements(sql).map((s) => testDb.d1.prepare(s)));
  await changeAccount({ two_factor_enabled: 1 });
  expect((await visitor.usePasskey(key)).ok).toBe(false);
  expect((await visitor.useCode(code)).ok).toBe(false);
});

test("codes can be tried ten times from one address", async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 11; i++) {
    // oxlint-disable-next-line no-await-in-loop -- counting tries in order
    const tried = await visitor.useCode("nope", "198.51.100.9");
    statuses.push(tried.status);
  }
  expect(statuses.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => 401));
  expect(statuses.at(-1)).toBe(429);
});
