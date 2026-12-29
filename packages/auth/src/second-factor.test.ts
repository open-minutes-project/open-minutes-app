/**
 * The second factor from enrollment to recovery, on a disposable account
 * (ADR 0024).
 */
import { buildSecurityReset, listSecurityEvents } from "@pma/db";
import {
  createTestDatabase,
  splitStatements,
  type TestDatabase,
} from "@pma/db/testing";
import { afterEach, beforeEach, expect, test } from "vitest";

import { adminSql } from "./admin-sql.ts";
import { assuranceNeed, createAuth, type Auth } from "./index.ts";
import { cookiesOf, fromBase32, type Cookie } from "./second-factor.fixture.ts";

const baseURL = "http://localhost:3000";
const email = "disposable@example.org";
const password = "a disposable password";

let testDb: TestDatabase;
let auth: Auth;

/**
 * Posts to a Better Auth endpoint, as the browser does.
 * @param path The endpoint.
 * @param body The JSON body.
 * @param cookie The cookies to send.
 * @returns The response.
 */
async function post(
  path: string,
  body: object,
  cookie: Cookie = "",
): Promise<Response> {
  // Better Auth's own limit is per address and per ten seconds.
  await testDb.db.deleteFrom("auth_rate_limit").execute();
  return await auth.handler(
    new Request(`${baseURL}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: baseURL,
        "cf-connecting-ip": "192.0.2.10",
        cookie,
      },
      body: JSON.stringify(body),
    }),
  );
}

/**
 * Signs in with the password.
 * @returns The cookies: a session, or a challenge once enrolled.
 */
async function signIn(): Promise<Cookie> {
  return cookiesOf(await post("/sign-in/email", { email, password }));
}

/**
 * What a session still needs once a second factor is required.
 * @param cookie The session.
 * @returns The need; "sign-in" when it's gone.
 */
async function need(cookie: Cookie) {
  const found = await auth.api.getSession({ headers: new Headers({ cookie }) });
  return found
    ? assuranceNeed(found.user, found.session, "required", new Date())
    : "sign-in";
}

/**
 * Turns on a second factor.
 * @param cookie A session.
 * @returns The new session, the backup codes, and a way to make codes.
 */
async function enroll(cookie: Cookie) {
  const started = (await (
    await post("/two-factor/enable", { password }, cookie)
  ).json()) as { totpURI: string; backupCodes: string[] };
  const secret = fromBase32(
    new URL(started.totpURI).searchParams.get("secret") ?? "",
  );
  const code = async () =>
    (await auth.api.generateTOTP({ body: { secret } })).code;
  const confirmed = await post(
    "/two-factor/verify-totp",
    { code: await code() },
    cookie,
  );
  expect(confirmed.status).toBe(200);
  return {
    cookie: cookiesOf(confirmed),
    backupCodes: started.backupCodes,
    code,
  };
}

/**
 * Makes or resets the account from the command line.
 * @param resetSecondFactor Whether to remove the second factor.
 * @returns Nothing.
 */
async function fromCommandLine(resetSecondFactor: boolean): Promise<void> {
  const account = { email, name: "Owner", password, resetSecondFactor };
  await testDb.d1.batch(
    splitStatements(await adminSql(account)).map((s) => testDb.d1.prepare(s)),
  );
}

/**
 * The account's recorded security events, oldest first.
 * @returns Each as `action outcome`.
 */
async function events(): Promise<string[]> {
  const { id } = await testDb.db
    .selectFrom("auth_user")
    .select("id")
    .executeTakeFirstOrThrow();
  const found = await listSecurityEvents(testDb.db, id);
  return found.map((e) => `${e.action} ${e.outcome}`).toReversed();
}

beforeEach(async () => {
  testDb = await createTestDatabase();
  auth = createAuth({
    db: testDb.db,
    secret: "test-secret-that-is-at-least-32-characters",
    baseURL,
  });
  await fromCommandLine(false);
});

afterEach(async () => {
  await testDb.dispose();
});

test("enrolling verifies this session and ends the others", async () => {
  const other = await signIn();
  const first = await signIn();
  expect(await need(first)).toBe("enroll");
  const { cookie } = await enroll(first);
  expect(await need(cookie)).toBeNull();
  expect(await need(first)).toBe("sign-in");
  expect(await need(other)).toBe("sign-in");
  expect(await events()).toEqual([
    "security.reset succeeded",
    "security.enroll succeeded",
  ]);
});

test("a wrong first code is recorded, and turns nothing on", async () => {
  const cookie = await signIn();
  await post("/two-factor/enable", { password }, cookie);
  const wrong = await post(
    "/two-factor/verify-totp",
    { code: "000000" },
    cookie,
  );
  expect(wrong.status).toBe(401);
  expect(await need(cookie)).toBe("enroll");
  expect(await events()).toContain("security.enroll failed");
});

test("a backup code signs in once, and both tries are recorded", async () => {
  const { backupCodes } = await enroll(await signIn());
  const [backup] = backupCodes;
  const recovered = await post(
    "/two-factor/verify-backup-code",
    { code: backup },
    await signIn(),
  );
  expect(recovered.status).toBe(200);
  expect(await need(cookiesOf(recovered))).toBeNull();
  const again = await post(
    "/two-factor/verify-backup-code",
    { code: backup },
    await signIn(),
  );
  expect(again.status).toBe(401);
  expect((await events()).slice(-2)).toEqual([
    "security.recover succeeded",
    "security.recover failed",
  ]);
  const stored = await testDb.db
    .selectFrom("audit_event")
    .selectAll()
    .execute();
  expect(JSON.stringify(stored)).not.toContain(backup);
});

test("changing the factor needs a recent code as well as the password", async () => {
  const first = await signIn();
  const options = (session = first) =>
    auth.handler(
      new Request(`${baseURL}/api/auth/passkey/generate-register-options`, {
        headers: { cookie: session, origin: baseURL },
      }),
    );
  expect((await options()).status).toBe(403);
  const { cookie, code } = await enroll(first);
  expect((await options(cookie)).status).toBe(200);
  await testDb.db
    .updateTable("auth_session")
    .set({ mfa_verified_at: "2026-01-01T00:00:00.000Z" })
    .execute();
  expect((await options(cookie)).status).toBe(403);
  const removal = await post("/passkey/delete-passkey", { id: "test" }, cookie);
  expect(removal.status).toBe(403);
  for (const path of [
    "/two-factor/disable",
    "/two-factor/generate-backup-codes",
  ]) {
    // oxlint-disable-next-line no-await-in-loop -- one session, in order
    const refused = await post(path, { password }, cookie);
    expect(refused.status).toBe(403);
  }
  await post("/two-factor/verify-totp", { code: await code() }, cookie);
  const off = await post("/two-factor/disable", { password }, cookie);
  expect(off.status).toBe(200);
  expect(await need(cookiesOf(off))).toBe("enroll");
});

test("a session can't show the secret, trust a device or change its password", async () => {
  const { cookie, code } = await enroll(await signIn());
  const secret = await post("/two-factor/get-totp-uri", { password }, cookie);
  expect(secret.status).toBe(404);
  const changed = await post(
    "/change-password",
    { currentPassword: password, newPassword: "another long password" },
    cookie,
  );
  expect(changed.status).toBe(404);
  const trusted = await post(
    "/two-factor/verify-totp",
    { code: await code(), trustDevice: true },
    cookie,
  );
  expect(trusted.status).toBe(400);
});

test("a signed-in session can't guess codes without end", async () => {
  const { cookie } = await enroll(await signIn());
  const statuses: number[] = [];
  for (let i = 0; i < 11; i++) {
    // oxlint-disable-next-line no-await-in-loop -- counting tries in order
    const tried = await post(
      "/two-factor/verify-totp",
      { code: "000000" },
      cookie,
    );
    statuses.push(tried.status);
  }
  expect(statuses.at(0)).toBe(401);
  expect(statuses.at(-1)).toBe(429);
});

test("the owner gets back in from the command line after losing everything", async () => {
  const { cookie } = await enroll(await signIn());
  await fromCommandLine(false);
  expect(await need(cookie)).toBe("sign-in");
  // Resetting only the password still leaves the second factor on.
  const challenged = await post("/sign-in/email", { email, password });
  expect(await challenged.json()).toMatchObject({ twoFactorRedirect: true });

  await fromCommandLine(true);
  const recovered = await signIn();
  expect(await need(recovered)).toBe("enroll");
  expect(await need((await enroll(recovered)).cookie)).toBeNull();
});

test("a reset on the site ends every session and connected app", async () => {
  const { cookie } = await enroll(await signIn());
  const { id } = await testDb.db
    .selectFrom("auth_user")
    .select("id")
    .executeTakeFirstOrThrow();
  const now = new Date().toISOString();
  await testDb.d1.batch([
    testDb.d1.prepare(
      "INSERT INTO auth_oauth_client (id, client_id, redirect_uris) VALUES ('c', 'c', '[]')",
    ),
    testDb.d1
      .prepare(
        `INSERT INTO auth_oauth_consent (id, client_id, user_id, scopes, created_at, updated_at) VALUES ('g', 'c', ?, '["research"]', ?, ?)`,
      )
      .bind(id, now, now),
  ]);
  const reset = buildSecurityReset(testDb.db, { id, role: "admin" }, now);
  await testDb.d1.batch(
    reset.map((s) => testDb.d1.prepare(s.sql).bind(...s.parameters)),
  );
  expect(await need(cookie)).toBe("sign-in");
  const left = await testDb.db
    .selectFrom("auth_oauth_consent")
    .select("id")
    .execute();
  expect(left).toEqual([]);
});
