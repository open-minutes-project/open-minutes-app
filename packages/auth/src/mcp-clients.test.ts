import { createTestDatabase, type TestDatabase } from "@pma/db/testing";
import { afterAll, beforeAll, expect, test } from "vitest";

import { createMcpAuth, MCP_CONNECT_PAGE, mcpResource } from "./mcp.ts";

const baseURL = "http://localhost:3000";

/** Documents real apps publish, as fetched on 2026-12-27. */
const claudeCode = {
  client_id: "https://claude.ai/oauth/claude-code-client-metadata",
  client_name: "Claude Code",
  client_uri: "https://claude.ai",
  redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"],
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  application_type: "native",
  token_endpoint_auth_method: "none",
};
const claude = {
  client_id: "https://claude.ai/oauth/mcp-oauth-client-metadata",
  client_name: "Claude",
  client_uri: "https://claude.ai",
  redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
  grant_types: [
    "authorization_code",
    "refresh_token",
    "urn:ietf:params:oauth:grant-type:jwt-bearer",
  ],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
};

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await createTestDatabase();
});

afterAll(async () => {
  await testDb.dispose();
});

/**
 * Asks for access as an app does.
 * @param document The app's metadata document.
 * @param redirectUri Where it asks to be sent back.
 * @returns Where it's sent.
 */
async function ask(
  document: { client_id: string },
  redirectUri: string,
): Promise<URL> {
  const query = new URLSearchParams({
    client_id: document.client_id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "research offline_access",
    state: "s",
    resource: mcpResource(baseURL),
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    code_challenge_method: "S256",
  });
  const response = await createMcpAuth({
    db: testDb.db,
    secret: "test-secret-that-is-at-least-32-characters",
    mfaStage: "enroll",
    baseURL,
    fetchClientMetadata: () => Promise.resolve(Response.json(document)),
  }).handler(new Request(`${baseURL}/api/auth/oauth2/authorize?${query}`));
  return new URL(response.headers.get("location") ?? "", baseURL);
}

test.each([
  ["Claude Code, on any port", claudeCode, "http://localhost:53124/callback"],
  ["Claude", claude, "https://claude.ai/api/mcp/auth_callback"],
])("%s can ask to connect", async (_name, document, redirectUri) => {
  const to = await ask(document, redirectUri);
  expect(to.searchParams.get("error")).toBeNull();
  expect(to.pathname).toBe(MCP_CONNECT_PAGE);
});

test("an app can't have the answer sent somewhere it didn't publish", async () => {
  const to = await ask(claude, "https://evil.example/callback");
  expect(to.origin).toBe(baseURL);
  expect(to.searchParams.get("error")).toBe("invalid_redirect");
});
