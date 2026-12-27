import {
  createTestDatabase,
  splitStatements,
  type TestDatabase,
} from "@pma/db/testing";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";

import { adminSql } from "./admin-sql.ts";
import { createAuth, type SessionUser } from "./index.ts";
import {
  createMcpAuth,
  MCP_CONNECT_PAGE,
  mcpResource,
  withMcpAdmin,
  type McpAuthConfig,
} from "./mcp.ts";

const baseURL = "http://localhost:3000";
const clientId = "https://client.example.com/oauth/client.json";
const redirectUri = "http://127.0.0.1:4321/callback";
const email = "owner@example.org";
const password = "correct horse battery";
const verifier = "a-code-verifier-that-is-long-enough-to-be-valid-1234";

let testDb: TestDatabase;
let config: McpAuthConfig;
let cookie: string;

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
function call(path: string, init: RequestInit = {}): Promise<Response> {
  return createMcpAuth(config).handler(new Request(baseURL + path, init));
}

/**
 * Where a response redirects to.
 * @param response The redirect.
 * @returns The full address.
 */
function locationOf(response: Response): URL {
  return new URL(response.headers.get("location") ?? "", baseURL);
}

/**
 * The page a client opens to ask for access.
 * @returns The path and query.
 */
async function authorizePath(): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return `/api/auth/oauth2/authorize?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "admin offline_access",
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
function redeem(grant: Record<string, string>): Promise<Response> {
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
interface Tokens {
  access_token: string;
  refresh_token: string;
}

/**
 * Signs a client in from start to finish, approving it as the admin.
 * @returns Its tokens.
 */
async function connect(): Promise<Tokens> {
  const asked = await call(await authorizePath(), { headers: { cookie } });
  const page = locationOf(asked);
  expect(page.pathname).toBe(MCP_CONNECT_PAGE);
  const approved = await call("/api/auth/oauth2/consent", {
    method: "POST",
    headers: { "content-type": "application/json", cookie, origin: baseURL },
    body: JSON.stringify({ accept: true, oauth_query: page.search.slice(1) }),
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
async function guard(
  token?: string,
): Promise<{ status: number; admin: SessionUser | undefined; auth: string }> {
  let admin: SessionUser | undefined;
  const response = await withMcpAdmin(
    new Request(mcpResource(baseURL), {
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
    config,
    (user) => {
      admin = user;
      return Promise.resolve(new Response("ok"));
    },
  );
  const auth = response.headers.get("www-authenticate") ?? "";
  return { status: response.status, admin, auth };
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  config = {
    db: testDb.db,
    secret: "test-secret-that-is-at-least-32-characters",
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
});

afterAll(async () => {
  await testDb.dispose();
});

beforeEach(async () => {
  await testDb.db
    .updateTable("auth_user")
    .set({ role: "admin", suspended_at: null })
    .execute();
  // Each test approves the client afresh.
  await testDb.db.deleteFrom("auth_oauth_consent").execute();
  await testDb.db.deleteFrom("auth_rate_limit").execute();
});

describe("discovery", () => {
  test("a client without a token is told where to sign in", async () => {
    const { status, auth } = await guard();
    expect(status).toBe(401);
    expect(auth).toContain(
      `${baseURL}/.well-known/oauth-protected-resource/mcp`,
    );
  });

  test("the metadata names the server and its sign-in", async () => {
    const resource = await call("/.well-known/oauth-protected-resource/mcp");
    expect(await resource.json()).toMatchObject({
      resource: `${baseURL}/mcp`,
      authorization_servers: [`${baseURL}/api/auth`],
      scopes_supported: ["admin"],
    });
    const server = await call(
      "/.well-known/oauth-authorization-server/api/auth",
    );
    const metadata = (await server.json()) as Record<string, unknown>;
    expect(metadata).toMatchObject({
      issuer: `${baseURL}/api/auth`,
      client_id_metadata_document_supported: true,
      code_challenge_methods_supported: ["S256"],
    });
    expect(metadata).not.toHaveProperty("registration_endpoint");
  });
});

describe("connecting", () => {
  test("a signed-out visitor is sent to the connect page", async () => {
    const response = await call(await authorizePath());
    const to = locationOf(response);
    expect(to.pathname).toBe(MCP_CONNECT_PAGE);
    expect(to.searchParams.get("client_id")).toBe(clientId);
  });

  test("an approved client gets a token that identifies the admin", async () => {
    const tokens = await connect();
    const { status, admin } = await guard(tokens.access_token);
    expect(status).toBe(200);
    expect(admin).toMatchObject({ email, role: "admin" });
  });

  test("a refresh token keeps the client connected", async () => {
    const tokens = await connect();
    const response = await redeem({
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    });
    expect(response.status).toBe(200);
    const next = (await response.json()) as Tokens;
    expect((await guard(next.access_token)).status).toBe(200);
  });

  test("the token isn't a session, and a session isn't a token", async () => {
    const tokens = await connect();
    const session = await createAuth(config).api.getSession({
      headers: new Headers({ authorization: `Bearer ${tokens.access_token}` }),
    });
    expect(session).toBeNull();
    const sessionToken = cookie.slice(cookie.indexOf("=") + 1);
    expect((await guard(decodeURIComponent(sessionToken))).status).toBe(401);
  });
});

describe("losing access", () => {
  test("a demoted or suspended admin's token stops working at once", async () => {
    const { access_token: token } = await connect();
    await testDb.db
      .updateTable("auth_user")
      .set({ role: "contributor" })
      .execute();
    expect((await guard(token)).status).toBe(403);
    await testDb.db
      .updateTable("auth_user")
      .set({ role: "admin", suspended_at: "2026-12-27T00:00:00.000Z" })
      .execute();
    expect((await guard(token)).status).toBe(403);
  });

  test("removing the approval disconnects the client at once", async () => {
    const { access_token: token } = await connect();
    await testDb.db.deleteFrom("auth_oauth_consent").execute();
    const refused = await guard(token);
    expect(refused.status).toBe(401);
    expect(refused.auth).toContain("oauth-protected-resource");
  });
});
