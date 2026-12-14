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

import { normalizeDeviceTokenRequest } from "./device-authorization-http.ts";
import {
  approveTranscriptionDeviceRequest,
  denyTranscriptionDeviceRequest,
  verifyTranscriptionDeviceRequest,
} from "./device-authorization.ts";

const baseURL = "http://localhost:3000";
const adminEmail = "device-decisions@example.org";
const adminPassword = "device decisions password";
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
 * @returns The response.
 */
function callAuth(
  path: string,
  method: "POST",
  body: object,
): Promise<Response> {
  return auth.handler(
    new Request(baseURL + "/api/auth" + path, {
      method,
      headers: {
        "content-type": "application/json",
        origin: baseURL,
        "cf-connecting-ip": "192.0.2." + nextIp++,
      },
      body: JSON.stringify(body),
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
 * Creates and verifies a pending code for the seeded admin.
 * @returns The device and user codes.
 */
async function pendingCode(): Promise<{
  device_code: string;
  user_code: string;
}> {
  const code = await createDeviceCode();
  await verifyTranscriptionDeviceRequest({
    auth,
    db: testDb.db,
    admin,
    headers: adminHeaders,
    userCode: code.user_code,
    now,
  });
  return code;
}

/**
 * Polls a device code once for its token response.
 * @param deviceCode The device code.
 * @returns The token response.
 */
function pollToken(deviceCode: string): Promise<Response> {
  return callAuth("/device/token", "POST", {
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    device_code: deviceCode,
    client_id: TRANSCRIPTION_WORKER_CLIENT_ID,
  });
}

/**
 * Approves or denies a pending code.
 * @param decision Which action to take.
 * @param userCode The code.
 * @returns The action result.
 */
function decide(decision: "approve" | "deny", userCode: string) {
  const input = {
    auth,
    db: testDb.db,
    admin,
    headers: adminHeaders,
    userCode,
    now,
  };
  return decision === "approve"
    ? approveTranscriptionDeviceRequest(input)
    : denyTranscriptionDeviceRequest(input);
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
    name: "Decision Admin",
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

test("approves a pending worker code so the CLI can exchange it", async () => {
  const code = await pendingCode();
  expect(await decide("approve", code.user_code)).toEqual({ ok: true });
  expect(
    await testDb.db
      .selectFrom("auth_device_code")
      .select("status")
      .where("user_code", "=", code.user_code)
      .executeTakeFirstOrThrow(),
  ).toEqual({ status: "approved" });
  await expect(decide("approve", code.user_code)).rejects.toMatchObject({
    statusCode: 409,
    code: "already_processed",
    deviceStatus: "approved",
  });
  const token = await pollToken(code.device_code);
  expect(token.status).toBe(200);
  expect(await token.json()).toMatchObject({
    access_token: expect.any(String),
    token_type: "Bearer",
  });
});

test("denies a pending worker code with access_denied at token exchange", async () => {
  const code = await pendingCode();
  expect(await decide("deny", code.user_code)).toEqual({ ok: true });
  const token = await pollToken(code.device_code);
  expect(token.status).toBe(400);
  expect(await token.json()).toMatchObject({ error: "access_denied" });
});

test("normalizes the CLI's form-encoded token request for Better Auth", async () => {
  const code = await pendingCode();
  expect(await decide("approve", code.user_code)).toEqual({ ok: true });
  const request = new Request(baseURL + "/api/auth/device/token", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: baseURL,
      "cf-connecting-ip": "192.0.2." + nextIp++,
    },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: code.device_code,
      client_id: TRANSCRIPTION_WORKER_CLIENT_ID,
    }).toString(),
  });
  const normalized = await normalizeDeviceTokenRequest(
    request,
    "/api/auth/device/token",
  );
  expect(normalized.headers.get("content-type")).toBe("application/json");
  const token = await auth.handler(normalized);
  expect(token.status).toBe(200);
  expect(await token.json()).toMatchObject({
    access_token: expect.any(String),
  });
});
