/** An MCP client that signs in from start to finish, for tests. */
import {
  createTestDatabase,
  splitStatements,
  type TestDatabase,
} from "@pma/db/testing";
import { expect } from "vitest";

import { adminSql } from "./admin-sql.ts";
import { createAuth, type SessionUser } from "./index.ts";
import {
  createMcpAuth,
  MCP_CONNECT_PAGE,
  mcpResource,
  withMcpAdmin,
  type McpAuthConfig,
  type McpCaller,
} from "./mcp.ts";

export const baseURL = "http://localhost:3000";
export const clientId = "https://client.example.com/oauth/client.json";
const redirectUri = "http://127.0.0.1:4321/callback";
export const email = "owner@example.org";
const password = "correct horse battery";
const verifier = "a-code-verifier-that-is-long-enough-to-be-valid-1234";

export let testDb: TestDatabase;
export let config: McpAuthConfig;
/** The admin's session. */
export let cookie: string;

/**
 * Serves the client's metadata document, as its publisher would.
 * @returns The document.
 */
function clientDocument(): Promise<Response> {
  return Promise.resolve(
    Response.json({
      client_id: clientId,
      client_name: "Example Client",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  );
}

/**
 * Sends a request to MCP sign-in. Each call makes its own instance, as the
 * Worker does.
 * @param path The path and query.
 * @param init The request options.
 * @returns The response.
 */
export function call(path: string, init: RequestInit = {}): Promise<Response> {
  return createMcpAuth(config).handler(new Request(baseURL + path, init));
}

/**
 * Where a response redirects to.
 * @param response The redirect.
 * @returns The full address.
 */
export function locationOf(response: Response): URL {
  return new URL(response.headers.get("location") ?? "", baseURL);
}

/**
 * The page a client opens to ask for access.
 * @param scope What it asks for.
 * @returns The path and query.
 */
export async function authorizePath(scope: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return `/api/auth/oauth2/authorize?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope,
    state: "some-state",
    resource: mcpResource(baseURL),
    code_challenge: Buffer.from(digest).toString("base64url"),
    code_challenge_method: "S256",
  })}`;
}

/**
 * Trades a grant for tokens.
 * @param grant The form fields.
 * @returns The response.
 */
export function redeem(grant: Record<string, string>): Promise<Response> {
  return call("/api/auth/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      resource: mcpResource(baseURL),
      ...grant,
    }),
  });
}

/** What the token endpoint returns. */
export interface Tokens {
  access_token: string;
  refresh_token: string;
}

/**
 * Signs a client in from start to finish, approving it as the admin.
 * @param asks What the client asks for.
 * @param allows What the admin allows; everything asked for by default.
 * @returns Its tokens.
 */
export async function connect(
  asks = "research offline_access",
  allows = asks,
): Promise<Tokens> {
  const asked = await call(await authorizePath(asks), { headers: { cookie } });
  const page = locationOf(asked);
  expect(page.pathname).toBe(MCP_CONNECT_PAGE);
  const approved = await call("/api/auth/oauth2/consent", {
    method: "POST",
    headers: { "content-type": "application/json", cookie, origin: baseURL },
    body: JSON.stringify({
      accept: true,
      scope: allows,
      oauth_query: page.search.slice(1),
    }),
  });
  expect(approved.status).toBe(200);
  const back = new URL(((await approved.json()) as { url: string }).url);
  expect(back.origin + back.pathname).toBe(redirectUri);
  expect(back.searchParams.get("state")).toBe("some-state");
  const response = await redeem({
    grant_type: "authorization_code",
    code: back.searchParams.get("code") ?? "",
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });
  expect(response.status).toBe(200);
  return (await response.json()) as Tokens;
}

/**
 * Calls the MCP server's guard with a token.
 * @param token The bearer token, if any.
 * @returns The status, and the admin it let in.
 */
export async function guard(token?: string): Promise<{
  status: number;
  admin: SessionUser | undefined;
  access: string[];
  auth: string;
}> {
  let caller: McpCaller | undefined;
  const response = await withMcpAdmin(
    new Request(mcpResource(baseURL), {
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
    config,
    (found) => {
      caller = found;
      return Promise.resolve(new Response("ok"));
    },
  );
  const auth = response.headers.get("www-authenticate") ?? "";
  return {
    status: response.status,
    admin: caller?.admin,
    access: [...(caller?.access ?? [])],
    auth,
  };
}

/**
 * Makes the database, the admin and their session. Call before all tests.
 * @returns Nothing.
 */
export async function setUp(): Promise<void> {
  testDb = await createTestDatabase();
  config = {
    db: testDb.db,
    secret: "test-secret-that-is-at-least-32-characters",
    mfaStage: "enroll",
    baseURL,
    fetchClientMetadata: clientDocument,
  };
  const sql = await adminSql({ email, name: "Owner", password });
  await testDb.d1.batch(splitStatements(sql).map((s) => testDb.d1.prepare(s)));
  const signedIn = await createAuth(config).handler(
    new Request(`${baseURL}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: baseURL },
      body: JSON.stringify({ email, password }),
    }),
  );
  cookie = (signedIn.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

/**
 * Puts back what a test may have changed. Call before each test.
 * @returns Nothing.
 */
export async function reset(): Promise<void> {
  config.mfaStage = "enroll";
  await testDb.db
    .updateTable("auth_user")
    .set({ role: "admin", suspended_at: null, two_factor_enabled: 0 })
    .execute();
  // Each test approves the client afresh.
  await testDb.db.deleteFrom("auth_oauth_consent").execute();
  await testDb.db.deleteFrom("auth_rate_limit").execute();
}
