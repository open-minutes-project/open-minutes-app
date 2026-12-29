import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";

import { createAuth } from "./index.ts";
import {
  baseURL,
  call,
  authorizePath,
  clientId,
  config,
  connect,
  cookie,
  email,
  guard,
  locationOf,
  redeem,
  reset,
  setUp,
  testDb,
  type Tokens,
} from "./mcp.fixture.ts";
import { MCP_ACCESS, MCP_CONNECT_PAGE } from "./mcp.ts";

beforeAll(setUp);

afterAll(async () => {
  await testDb.dispose();
});

beforeEach(reset);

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
      scopes_supported: MCP_ACCESS,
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
    const response = await call(await authorizePath("research"));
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
