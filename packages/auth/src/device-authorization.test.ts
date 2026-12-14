import {
  createTestDatabase,
  splitStatements,
  type TestDatabase,
} from "@pma/db/testing";
import { afterAll, beforeAll, expect, test } from "vitest";

import { adminSql } from "./admin-sql.ts";
import {
  createAuth,
  TRANSCRIPTION_WORKER_CLIENT_ID,
  type Auth,
} from "./index.ts";

const baseURL = "http://localhost:3000";
const adminEmail = "device-admin@example.org";
const adminPassword = "device authorization password";

let testDb: TestDatabase;
let auth: Auth;
let nextIp = 1;

/**
 * Posts JSON to a Better Auth endpoint.
 * @param path The endpoint, under `/api/auth`.
 * @param body The JSON body.
 * @param cookie An optional cookie header.
 * @returns The handler's response.
 */
function postAuth(path: string, body: object, cookie = ""): Promise<Response> {
  return auth.handler(
    new Request(baseURL + "/api/auth" + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: baseURL,
        "cf-connecting-ip": "192.0.2." + nextIp++,
        cookie,
      },
      body: JSON.stringify(body),
    }),
  );
}

/**
 * Posts a form-encoded request as the command-line client does.
 * @param path The endpoint, under `/api/auth`.
 * @param fields The form fields.
 * @returns The handler's response.
 */
function postFormAuth(
  path: string,
  fields: Record<string, string>,
): Promise<Response> {
  return auth.handler(
    new Request(baseURL + "/api/auth" + path, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: baseURL,
        "cf-connecting-ip": "192.0.2." + nextIp++,
      },
      body: new URLSearchParams(fields).toString(),
    }),
  );
}

/**
 * Starts a device authorization request for the worker CLI.
 * @returns The code response.
 */
async function requestCode(): Promise<{
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
}> {
  const response = await postAuth("/device/code", {
    client_id: TRANSCRIPTION_WORKER_CLIENT_ID,
  });
  expect(response.status).toBe(200);
  return (await response.json()) as Awaited<ReturnType<typeof requestCode>>;
}

/**
 * Signs in the device-flow admin and returns their cookie header.
 * @returns The cookie header.
 */
async function adminCookie(): Promise<string> {
  const sql = await adminSql({
    email: adminEmail,
    name: "Device Admin",
    password: adminPassword,
  });
  await testDb.d1.batch(splitStatements(sql).map((s) => testDb.d1.prepare(s)));
  const response = await postAuth("/sign-in/email", {
    email: adminEmail,
    password: adminPassword,
  });
  expect(response.status).toBe(200);
  return (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

/**
 * Polls a device code for its temporary session token.
 * @param deviceCode The device code.
 * @returns The token response body.
 */
async function pollToken(deviceCode: string): Promise<Response> {
  return await postAuth("/device/token", {
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    device_code: deviceCode,
    client_id: TRANSCRIPTION_WORKER_CLIENT_ID,
  });
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  auth = createAuth({
    db: testDb.db,
    secret: "test-secret-that-is-at-least-32-characters",
    baseURL,
  });
});

afterAll(async () => {
  await testDb.dispose();
});

test("issues short-lived codes only to the transcription worker", async () => {
  const code = await requestCode();
  expect(code).toMatchObject({
    verification_uri: baseURL + "/admin/device",
    expires_in: 600,
    interval: 5,
  });
  expect(code.device_code).toMatch(/^[A-Za-z0-9]+$/u);
  expect(code.user_code).toMatch(/^[A-Z2-9]{8}$/u);
  expect(code.verification_uri_complete).toBe(
    baseURL + "/admin/device?user_code=" + code.user_code,
  );

  const refused = await postAuth("/device/code", { client_id: "someone-else" });
  expect(refused.status).toBe(400);
  expect(await refused.json()).toMatchObject({ error: "invalid_client" });
});

test("polls pending until an admin approves, then yields a bearer session", async () => {
  const cookie = await adminCookie();
  const pending = await requestCode();
  const waiting = await pollToken(pending.device_code);
  expect(waiting.status).toBe(400);
  expect(await waiting.json()).toMatchObject({
    error: "authorization_pending",
  });

  const code = await requestCode();
  const verify = await auth.handler(
    new Request(baseURL + "/api/auth/device?user_code=" + code.user_code, {
      headers: { cookie, "cf-connecting-ip": "192.0.2." + nextIp++ },
    }),
  );
  expect(verify.status).toBe(200);
  expect(await verify.json()).toMatchObject({
    user_code: code.user_code,
    status: "pending",
    client_id: TRANSCRIPTION_WORKER_CLIENT_ID,
  });

  const approve = await postAuth(
    "/device/approve",
    { userCode: code.user_code },
    cookie,
  );
  expect(approve.status).toBe(200);
  const token = await pollToken(code.device_code);
  expect(token.status).toBe(200);
  const body = (await token.json()) as { access_token: string };
  const session = await auth.api.getSession({
    headers: new Headers({ authorization: "Bearer " + body.access_token }),
  });
  expect(session?.user.email).toBe(adminEmail);
  expect(session?.user.role).toBe("admin");
});

test("accepts the CLI's form-encoded device-code request", async () => {
  const requested = await postFormAuth("/device/code", {
    client_id: TRANSCRIPTION_WORKER_CLIENT_ID,
  });
  expect(requested.status).toBe(200);
  const code = (await requested.json()) as {
    device_code: string;
    user_code: string;
  };
  expect(code.user_code).toMatch(/^[A-Z2-9]{8}$/u);
});
