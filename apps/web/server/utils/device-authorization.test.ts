import {
  createAuth,
  TRANSCRIPTION_WORKER_CLIENT_ID,
  type Auth,
  type SessionUser,
} from "@pma/auth";
import { adminSql } from "@pma/auth/admin-sql";
import {
  createTestDatabase,
  splitStatements,
  type TestDatabase,
} from "@pma/db/testing";
import { afterAll, beforeAll, expect, test } from "vitest";

import { blocksDeviceAuthorizationEndpoint } from "./device-authorization-http.ts";
import { verifyTranscriptionDeviceRequest } from "./device-authorization.ts";

const baseURL = "http://localhost:3000";
const adminEmail = "device-flow@example.org";
const adminPassword = "device flow password";
const now = new Date("2026-12-14T22:00:00.000Z");

let testDb: TestDatabase;
let auth: Auth;
let admin: SessionUser;
let adminHeaders: Headers;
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
 * Starts a device code for the transcription worker.
 * @returns The code response.
 */
async function createDeviceCode(): Promise<{
  device_code: string;
  user_code: string;
}> {
  const response = await callAuth("/device/code", "POST", {
    client_id: TRANSCRIPTION_WORKER_CLIENT_ID,
  });
  expect(response.status).toBe(200);
  return (await response.json()) as { device_code: string; user_code: string };
}

/**
 * Adds a synthetic device-code row with the required columns.
 * @param fields Values that differ from a valid pending worker request.
 * @returns Nothing.
 */
async function addDeviceCode(
  fields: Partial<{
    id: string;
    device_code: string;
    user_code: string;
    user_id: string | null;
    expires_at: string;
    status: string;
    client_id: string;
  }> = {},
): Promise<void> {
  const id = fields.id ?? crypto.randomUUID();
  await testDb.db
    .insertInto("auth_device_code")
    .values({
      id,
      device_code: fields.device_code ?? "device-" + id,
      user_code: fields.user_code ?? "VALID234",
      user_id: fields.user_id ?? null,
      expires_at: fields.expires_at ?? "2026-12-14T22:10:00.000Z",
      status: fields.status ?? "pending",
      last_polled_at: null,
      polling_interval: null,
      client_id: fields.client_id ?? TRANSCRIPTION_WORKER_CLIENT_ID,
      scope: null,
    })
    .execute();
}

/**
 * Verifies a code as the seeded admin.
 * @param userCode The code to verify.
 * @param actor The admin making the request.
 * @returns The pending verification.
 */
function verify(userCode: string, actor = admin) {
  return verifyTranscriptionDeviceRequest({
    auth,
    db: testDb.db,
    admin: actor,
    headers: adminHeaders,
    userCode,
    now,
  });
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  auth = createAuth({
    db: testDb.db,
    secret: "test-secret-that-is-at-least-32-characters",
    baseURL,
  });
  const sql = await adminSql({
    email: adminEmail,
    name: "Device Admin",
    password: adminPassword,
  });
  await testDb.d1.batch(splitStatements(sql).map((s) => testDb.d1.prepare(s)));
  const signedIn = await callAuth("/sign-in/email", "POST", {
    email: adminEmail,
    password: adminPassword,
  });
  const cookie = (signedIn.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  adminHeaders = new Headers({ cookie });
  admin = (await auth.api.getSession({ headers: adminHeaders }))!.user;
});

afterAll(async () => {
  await testDb.dispose();
});

test("claims a pending transcription-worker code for the signed-in admin", async () => {
  const code = await createDeviceCode();
  expect(await verify(code.user_code)).toEqual({
    userCode: code.user_code,
    status: "pending",
    client: "Open Minutes transcription worker",
  });
  expect(
    await testDb.db
      .selectFrom("auth_device_code")
      .select("user_id")
      .where("user_code", "=", code.user_code)
      .executeTakeFirstOrThrow(),
  ).toEqual({ user_id: admin.id });
});

test("refuses a non-admin before reading a code", async () => {
  const reader = { id: "reader", role: "reader" } as SessionUser;
  await expect(verify("ABCD2345", reader)).rejects.toMatchObject({
    statusCode: 403,
  });
});

test("rejects an unknown code with a clear error", async () => {
  await expect(verify("NOPE2345")).rejects.toMatchObject({
    statusCode: 404,
    code: "unknown_code",
  });
});

test("rejects a code issued to another client", async () => {
  await addDeviceCode({
    user_code: "WRONG234",
    client_id: "some-other-client",
  });
  await expect(verify("WRONG234")).rejects.toMatchObject({
    statusCode: 400,
    code: "unknown_client",
  });
});

test("rejects an expired code", async () => {
  await addDeviceCode({
    user_code: "OLD23456",
    expires_at: "2026-12-14T21:59:59.000Z",
  });
  await expect(verify("OLD23456")).rejects.toMatchObject({
    statusCode: 410,
    code: "expired",
  });
});

test("rejects an already processed code", async () => {
  await addDeviceCode({
    user_code: "DONE2345",
    status: "approved",
    user_id: admin.id,
  });
  await expect(verify("DONE2345")).rejects.toMatchObject({
    statusCode: 409,
    code: "already_processed",
    deviceStatus: "approved",
  });
});

test("rejects an already denied code", async () => {
  await addDeviceCode({
    user_code: "DENY2345",
    status: "denied",
    user_id: admin.id,
  });
  await expect(verify("DENY2345")).rejects.toMatchObject({
    statusCode: 409,
    code: "already_processed",
    deviceStatus: "denied",
  });
});

test("rejects a code already claimed by another admin", async () => {
  await addDeviceCode({
    user_code: "OTHER234",
    user_id: "another-admin",
  });
  await expect(verify("OTHER234")).rejects.toMatchObject({
    statusCode: 403,
    code: "claimed",
  });
});

test("blocks browser verification and decisions while keeping CLI endpoints", () => {
  expect(blocksDeviceAuthorizationEndpoint("/api/auth/device")).toBe(true);
  expect(blocksDeviceAuthorizationEndpoint("/api/auth/device/")).toBe(true);
  expect(blocksDeviceAuthorizationEndpoint("/api/auth/device/approve")).toBe(
    true,
  );
  expect(blocksDeviceAuthorizationEndpoint("/api/auth/device/deny")).toBe(true);
  expect(blocksDeviceAuthorizationEndpoint("/api/auth/device/code")).toBe(
    false,
  );
  expect(blocksDeviceAuthorizationEndpoint("/api/auth/device/token")).toBe(
    false,
  );
});
