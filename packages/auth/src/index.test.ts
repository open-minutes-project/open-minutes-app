import {
  createTestDatabase,
  splitStatements,
  type TestDatabase,
} from "@pma/db/testing";
import { getMigrations } from "better-auth/db/migration";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { adminSql } from "./admin-sql.ts";
import {
  authOptions,
  createAuth,
  isAdmin,
  type Auth,
  type SessionUser,
} from "./index.ts";

const baseURL = "http://localhost:3000";
const config = (testDb: TestDatabase) => ({
  db: testDb.db,
  secret: "test-secret-that-is-at-least-32-characters",
  baseURL,
});

let testDb: TestDatabase;
let auth: Auth;

/**
 * Runs SQL from `adminSql` against the test database.
 * @param sql Statements separated by `;`.
 * @returns Nothing.
 */
async function run(sql: string): Promise<void> {
  await testDb.d1.batch(splitStatements(sql).map((s) => testDb.d1.prepare(s)));
}

let nextIp = 1;

/**
 * Signs in through Better Auth's HTTP handler, like the browser does. Each
 * call comes from a new IP unless one is given, to stay under the rate limit.
 * @param email The account's email.
 * @param password The password to try.
 * @param ip The visitor's IP, as Cloudflare reports it.
 * @returns The handler's response.
 */
function signIn(
  email: string,
  password: string,
  ip = `192.0.2.${nextIp++}`,
): Promise<Response> {
  return auth.handler(
    new Request(`${baseURL}/api/auth/sign-in/email`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: baseURL,
        "cf-connecting-ip": ip,
      },
      body: JSON.stringify({ email, password }),
    }),
  );
}

/**
 * The session cookie from a sign-in response, ready for a `cookie` header.
 * @param response A sign-in response.
 * @returns `name=value` of the first cookie set.
 */
function sessionCookie(response: Response): string {
  return (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

/**
 * Creates or resets the test admin.
 * @param password The password to set.
 * @param email The admin's email.
 * @returns Nothing.
 */
async function makeAdmin(
  password: string,
  email = "owner@example.org",
): Promise<void> {
  await run(await adminSql({ email, name: "Owner", password }));
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  auth = createAuth(config(testDb));
});

afterAll(async () => {
  await testDb.dispose();
});

describe("auth schema", () => {
  test("the migrations create every table and column Better Auth expects", async () => {
    const plan = await getMigrations(authOptions(config(testDb)));
    expect({
      create: plan.toBeCreated.map((t) => t.table),
      add: plan.toBeAdded.map((t) => [t.table, Object.keys(t.fields)]),
      indexes: plan.toBeAddedIndexes.map((i) => i.name),
      problems: plan.schemaProblems,
    }).toEqual({ create: [], add: [], indexes: [], problems: [] });
  });
});

describe("sign-up", () => {
  test("public sign-up is refused", async () => {
    const response = await auth.handler(
      new Request(`${baseURL}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: baseURL },
        body: JSON.stringify({
          email: "someone@example.org",
          name: "Someone",
          password: "a-long-enough-password",
        }),
      }),
    );
    expect(response.ok).toBe(false);
    const users = await testDb.db
      .selectFrom("auth_user")
      .select("email")
      .execute();
    expect(users).toEqual([]);
  });
});

describe("sign-in", () => {
  test("an admin created by adminSql can sign in and is an admin", async () => {
    await makeAdmin("correct horse battery", "Owner@Example.org");
    const response = await signIn("owner@example.org", "correct horse battery");
    expect(response.status).toBe(200);
    const session = await auth.api.getSession({
      headers: new Headers({ cookie: sessionCookie(response) }),
    });
    expect(session?.user.email).toBe("owner@example.org");
    expect(isAdmin(session?.user)).toBe(true);
  });

  test("a wrong password is refused", async () => {
    const response = await signIn("owner@example.org", "wrong password!!");
    expect(response.status).toBe(401);
  });
});

describe("password reset", () => {
  test("re-running adminSql replaces the password and ends sessions", async () => {
    const before = await signIn("owner@example.org", "correct horse battery");
    const cookie = sessionCookie(before);
    await makeAdmin("a brand new password");
    expect(
      await auth.api.getSession({ headers: new Headers({ cookie }) }),
    ).toBeNull();
    expect(
      (await signIn("owner@example.org", "correct horse battery")).status,
    ).toBe(401);
    expect(
      (await signIn("owner@example.org", "a brand new password")).status,
    ).toBe(200);
    const users = await testDb.db
      .selectFrom("auth_user")
      .select("id")
      .execute();
    expect(users).toHaveLength(1);
  });
});

describe("rate limit", () => {
  test("repeated sign-in attempts from one IP are throttled", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      // oxlint-disable-next-line no-await-in-loop -- attempts must be sequential
      const response = await signIn(
        "owner@example.org",
        "guess guess guess",
        "198.51.100.7",
      );
      statuses.push(response.status);
    }
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("isAdmin", () => {
  test("is false without a user or for a non-admin role", () => {
    expect(isAdmin(null)).toBe(false);
    expect(isAdmin({ role: "user" } as SessionUser)).toBe(false);
  });
});

describe("adminSql", () => {
  test("rejects short passwords and bad emails", async () => {
    await expect(
      adminSql({ email: "a@b.c", name: "A", password: "short" }),
    ).rejects.toThrow(/at least/u);
    await expect(
      adminSql({ email: "nope", name: "A", password: "long enough pass" }),
    ).rejects.toThrow(/email/u);
  });
});

const sentLinks: { email: string; token: string; next: string | null }[] = [];
let linkAuth: Auth;

/**
 * Asks for a sign-in link, then follows it, as a reader would.
 * @param email The address.
 * @returns The session cookie, or an empty string when refused.
 */
async function signInByLink(email: string): Promise<string> {
  const ip = `203.0.113.${nextIp++}`;
  const ask = await linkAuth.handler(
    new Request(`${baseURL}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: baseURL,
        "cf-connecting-ip": ip,
      },
      body: JSON.stringify({ email, callbackURL: "/account" }),
    }),
  );
  expect(ask.status).toBe(200);
  const { token, next } = sentLinks.at(-1)!;
  expect(next).toBe("/account");
  const verify = await linkAuth.handler(
    new Request(
      `${baseURL}/api/auth/magic-link/verify?token=${token}&callbackURL=/account`,
      { headers: { "cf-connecting-ip": ip } },
    ),
  );
  return (verify.headers.get("set-cookie") ?? "").includes("session_token")
    ? sessionCookie(verify)
    : "";
}

beforeAll(() => {
  linkAuth = createAuth({
    ...config(testDb),
    sendSignInLink: (link) => {
      sentLinks.push(link);
      return Promise.resolve();
    },
  });
});

test.each(["generate-register-options", "list-user-passkeys"])(
  "passkey %s requires a session while sign-ups are closed",
  async (path) => {
    const cookie = await signInByLink("passkeys@example.org");
    const url = `${baseURL}/api/auth/passkey/${path}`;
    const guest = await linkAuth.handler(new Request(url));
    const reader = await linkAuth.handler(
      new Request(url, { headers: { cookie } }),
    );
    expect(guest.status).toBe(401);
    expect(reader.status).toBe(200);
  },
);

describe("email-link sign-in", () => {
  test("the first sign-in creates a reader", async () => {
    const cookie = await signInByLink("reader@example.org");
    const session = await linkAuth.api.getSession({
      headers: new Headers({ cookie }),
    });
    expect(session?.user.email).toBe("reader@example.org");
    expect(session?.user.role).toBe("reader");
    expect(isAdmin(session?.user)).toBe(false);
  });

  test("a suspended person can't start a session", async () => {
    await testDb.db
      .updateTable("auth_user")
      .set({ suspended_at: "2026-12-13T00:00:00Z" })
      .where("email", "=", "reader@example.org")
      .execute();
    expect(await signInByLink("reader@example.org")).toBe("");
  });

  test("without a sender, links are refused", async () => {
    const response = await auth.handler(
      new Request(`${baseURL}/api/auth/sign-in/magic-link`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: baseURL,
          "cf-connecting-ip": `203.0.113.${nextIp++}`,
        },
        body: JSON.stringify({ email: "x@example.org" }),
      }),
    );
    expect(response.ok).toBe(false);
  });
});
