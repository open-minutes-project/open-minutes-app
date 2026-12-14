import {
  createAuth,
  TRANSCRIPTION_WORKER_CLIENT_ID,
  type Auth,
  type SessionUser,
} from "@pma/auth";
import { adminSql } from "@pma/auth/admin-sql";
import {
  authenticateTranscriptionWorker,
  revokeTranscriptionWorker,
  type Db,
} from "@pma/db";
import {
  createTestDatabase,
  splitStatements,
  type TestDatabase,
} from "@pma/db/testing";
import { afterAll, beforeAll, expect, test } from "vitest";

import { enrollTranscriptionWorker } from "./transcription-enrollment.ts";

const baseURL = "http://localhost:3000";
const adminEmail = "enroll-admin@example.org";
const adminPassword = "enroll admin password";
const now = new Date("2026-12-14T22:00:00.000Z");

let testDb: TestDatabase;
let db: Db;
let auth: Auth;
let admin: SessionUser;
let adminHeaders: Headers;
let adminCookie: string;
let nextIp = 1;

/**
 * Calls a Better Auth endpoint.
 * @param path The endpoint under `/api/auth`.
 * @param method The HTTP method.
 * @param body The JSON body, if any.
 * @param headers Extra request headers.
 * @returns The response.
 */
function callAuth(
  path: string,
  method: "GET" | "POST",
  body?: object,
  headers: Record<string, string> = {},
): Promise<Response> {
  return auth.handler(
    new Request(baseURL + "/api/auth" + path, {
      method,
      headers: {
        origin: baseURL,
        "cf-connecting-ip": "192.0.2." + nextIp++,
        ...(body ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
}

/**
 * Gets an admin-approved device session token, as the CLI would.
 * @returns The temporary Better Auth session token.
 */
async function deviceSessionToken(): Promise<string> {
  const requested = await callAuth("/device/code", "POST", {
    client_id: TRANSCRIPTION_WORKER_CLIENT_ID,
  });
  const code = (await requested.json()) as {
    device_code: string;
    user_code: string;
  };
  const verify = await callAuth(
    "/device?user_code=" + code.user_code,
    "GET",
    undefined,
    { cookie: adminCookie },
  );
  expect(verify.status).toBe(200);
  const approve = await callAuth(
    "/device/approve",
    "POST",
    { userCode: code.user_code },
    { cookie: adminCookie },
  );
  expect(approve.status).toBe(200);
  const token = await callAuth("/device/token", "POST", {
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    device_code: code.device_code,
    client_id: TRANSCRIPTION_WORKER_CLIENT_ID,
  });
  expect(token.status).toBe(200);
  return ((await token.json()) as { access_token: string }).access_token;
}

/**
 * Calls enrollment with one authorization header and name.
 * @param authorization The raw Authorization header.
 * @param name The worker name.
 * @param enrollmentAuth The auth instance, normally the real one.
 * @returns The enrollment result.
 */
function enroll(
  authorization: string,
  name: string,
  enrollmentAuth = auth,
): ReturnType<typeof enrollTranscriptionWorker> {
  return enrollTranscriptionWorker({
    auth: enrollmentAuth,
    db,
    authorization,
    name,
    now,
  });
}

/**
 * Lists named workers, to assert a refused enrollment created none.
 * @param names The names to look for.
 * @returns Their rows.
 */
async function workersNamed(names: string[]): Promise<{ name: string }[]> {
  return await db
    .selectFrom("transcription_worker")
    .select("name")
    .where("name", "in", names)
    .execute();
}

/**
 * Inserts a signed-in reader and one active session token.
 * @returns The reader's raw session token.
 */
async function addReaderSession(): Promise<string> {
  await db
    .insertInto("auth_user")
    .values({
      id: "reader-user",
      name: "Reader",
      email: "reader-enroll@example.org",
      role: "reader",
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    })
    .execute();
  const token = "reader-session-token-0123456789";
  await db
    .insertInto("auth_session")
    .values({
      id: crypto.randomUUID(),
      expires_at: "2099-01-01T00:00:00.000Z",
      token,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      ip_address: null,
      user_agent: null,
      user_id: "reader-user",
    })
    .execute();
  return token;
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = testDb.db;
  auth = createAuth({
    db,
    secret: "test-secret-that-is-at-least-32-characters",
    baseURL,
  });
  const sql = await adminSql({
    email: adminEmail,
    name: "Enroll Admin",
    password: adminPassword,
  });
  await testDb.d1.batch(splitStatements(sql).map((s) => testDb.d1.prepare(s)));
  const signedIn = await callAuth("/sign-in/email", "POST", {
    email: adminEmail,
    password: adminPassword,
  });
  adminCookie = (signedIn.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  adminHeaders = new Headers({ cookie: adminCookie });
  admin = (await auth.api.getSession({ headers: adminHeaders }))!.user;
});

afterAll(async () => {
  await testDb.dispose();
});

test("creates one worker and invalidates only the temporary session", async () => {
  const sessionToken = await deviceSessionToken();
  const enrolled = await enroll("Bearer " + sessionToken, "  Hunter's Mac  ");
  expect(enrolled.id).toMatch(/^transcription_worker_/u);
  expect(enrolled.name).toBe("Hunter's Mac");
  expect(enrolled.token).toMatch(/^omtw_[\w-]{43}$/u);
  expect(
    await db
      .selectFrom("transcription_worker")
      .select(["id", "name", "created_by", "revoked_at"])
      .where("id", "=", enrolled.id)
      .executeTakeFirstOrThrow(),
  ).toEqual({
    id: enrolled.id,
    name: "Hunter's Mac",
    created_by: admin.id,
    revoked_at: null,
  });
  expect(
    await auth.api.getSession({
      headers: new Headers({ authorization: "Bearer " + sessionToken }),
    }),
  ).toBeNull();
  expect(await auth.api.getSession({ headers: adminHeaders })).not.toBeNull();
  await expect(
    enroll("Bearer " + sessionToken, "Replay"),
  ).rejects.toMatchObject({ statusCode: 401 });
  expect(
    await authenticateTranscriptionWorker(db, enrolled.token, now),
  ).toEqual({
    id: enrolled.id,
    name: "Hunter's Mac",
  });
  expect(await revokeTranscriptionWorker(db, enrolled.id, now)).toBe(true);
  expect(
    await authenticateTranscriptionWorker(db, enrolled.token, now),
  ).toBeUndefined();
});

test("refuses a reader bearer session and creates no worker", async () => {
  const readerToken = await addReaderSession();
  await expect(
    enroll("Bearer " + readerToken, "Reader Mac"),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(await workersNamed(["Reader Mac"])).toEqual([]);
});

test("ignores a browser cookie and creates no worker", async () => {
  await expect(enroll(adminCookie, "Cookie Mac")).rejects.toMatchObject({
    statusCode: 401,
  });
  expect(await workersNamed(["Cookie Mac"])).toEqual([]);
});

test("revokes the new worker if the temporary session cannot be invalidated", async () => {
  const failingAuth = {
    api: {
      getSession: () =>
        Promise.resolve({
          session: { token: "fake" },
          user: { ...admin, role: "admin" },
        }),
      revokeSession: () => Promise.reject(new Error("session delete failed")),
    },
  } as unknown as Auth;
  await expect(
    enroll("Bearer temporary-session-token", "Rollback Mac", failingAuth),
  ).rejects.toMatchObject({ statusCode: 500, code: "revocation_failed" });
  const row = await db
    .selectFrom("transcription_worker")
    .select("revoked_at")
    .where("name", "=", "Rollback Mac")
    .executeTakeFirstOrThrow();
  expect(row.revoked_at).not.toBeNull();
});

test("rejects empty and overlong worker names", async () => {
  await expect(enroll("Bearer anything", "   ")).rejects.toMatchObject({
    statusCode: 422,
  });
  await expect(enroll("Bearer anything", "x".repeat(81))).rejects.toMatchObject(
    { statusCode: 422 },
  );
});
