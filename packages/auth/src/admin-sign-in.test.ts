/**
 * How admins sign in (ADR 0012): never by email link, and with a second
 * factor once they turn one on.
 */
import {
  createTestDatabase,
  splitStatements,
  type TestDatabase,
} from "@pma/db/testing";
import { afterAll, beforeAll, expect, test } from "vitest";

import { adminSql } from "./admin-sql.ts";
import { createAuth, type Auth } from "./index.ts";

const baseURL = "http://localhost:3000";
const password = "second factor password";
const email = "mfa@example.org";
const sentLinks: string[] = [];

let testDb: TestDatabase;
let auth: Auth;

/**
 * Posts JSON to a Better Auth endpoint, as the browser does.
 * @param path The endpoint, under `/api/auth`.
 * @param body The JSON body.
 * @param cookie A `cookie` header, if any.
 * @returns The handler's response.
 */
function post(path: string, body: object, cookie = ""): Promise<Response> {
  return auth.handler(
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
 * Decodes RFC 4648 base32, as authenticator apps read the secret.
 * @param text Base32 text, without padding.
 * @returns The decoded text.
 */
function fromBase32(text: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...text.toUpperCase()]
    .map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const bytes = bits.match(/.{8}/gu) ?? [];
  return new TextDecoder().decode(
    Uint8Array.from(bytes, (b) => Number.parseInt(b, 2)),
  );
}

/**
 * The secret in an authenticator app's `otpauth://` address, decoded.
 * @param uri The address.
 * @returns The secret.
 */
function totpSecret(uri: string): string {
  return fromBase32(new URL(uri).searchParams.get("secret") ?? "");
}

/**
 * Turns on an authenticator-app second factor, as the security page does.
 * @param headers The admin's session cookie.
 * @returns The TOTP secret.
 */
async function enableTotp(headers: Headers): Promise<string> {
  const enabled = await auth.api.enableTwoFactor({
    body: { password },
    headers,
  });
  return "totpURI" in enabled ? totpSecret(enabled.totpURI) : "";
}

/**
 * The `name=value` part of each cookie a response sets.
 * @param response A response.
 * @returns The cookies.
 */
function cookiesOf(response: Response): string[] {
  return response.headers.getSetCookie().map((c) => c.split(";")[0] ?? "");
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  auth = createAuth({
    db: testDb.db,
    secret: "test-secret-that-is-at-least-32-characters",
    baseURL,
    sendSignInLink: (link) => {
      sentLinks.push(link.email);
      return Promise.resolve();
    },
  });
  const sql = await adminSql({ email, name: "Owner", password });
  await testDb.d1.batch(splitStatements(sql).map((s) => testDb.d1.prepare(s)));
});

afterAll(async () => {
  await testDb.dispose();
});

test("admins get no sign-in link", async () => {
  const response = await post("/sign-in/magic-link", { email });
  expect(response.status).toBe(200);
  expect(sentLinks).toEqual([]);
});

test("once on, a password alone doesn't sign an admin in", async () => {
  const first = await post("/sign-in/email", { email, password });
  const headers = new Headers({ cookie: cookiesOf(first).join("; ") });
  const secret = await enableTotp(headers);
  const setup = await auth.api.generateTOTP({ body: { secret } });
  await auth.api.verifyTOTP({ body: { code: setup.code }, headers });

  const again = await post("/sign-in/email", { email, password });
  expect(await again.json()).toMatchObject({ twoFactorRedirect: true });
  const cookies = cookiesOf(again);
  expect(cookies).not.toContainEqual(
    expect.stringMatching(/session_token=[^;]/u),
  );
  const pending = cookies.filter((c) => c.includes("two_factor")).join("; ");
  const { code } = await auth.api.generateTOTP({ body: { secret } });
  const verified = await post("/two-factor/verify-totp", { code }, pending);
  expect(verified.status).toBe(200);
  expect(verified.headers.get("set-cookie")).toContain("session_token=");
});
