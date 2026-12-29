/** Steps an app takes to sign in to the admin MCP server and use it. */
import { createHash } from "node:crypto";

import { expect, type APIRequestContext, type Page } from "@playwright/test";

import { expectAccessible, submitAdminSignIn } from "./admin-helpers.ts";

const callback = "http://127.0.0.1:4321/callback";
const verifier = "an-e2e-code-verifier-that-is-long-enough-123456";
/** The MCP server on the e2e site. */
export const resource = "http://localhost:3000/mcp";

const authorizeQuery = new URLSearchParams({
  client_id: "e2e-mcp-client",
  redirect_uri: callback,
  response_type: "code",
  scope:
    "research operations diagnostics review vendors publish sources jobs destructive offline_access",
  state: "e2e",
  resource,
  code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  code_challenge_method: "S256",
});

/**
 * Sends one MCP request, as a client of the 2025 protocol does.
 * @param request An API context without cookies.
 * @param token The access token.
 * @param method The MCP method.
 * @param params Its parameters.
 * @returns The status and the result.
 */
export async function mcp(
  request: APIRequestContext,
  token: string,
  method: string,
  params: object = {},
): Promise<{ status: number; result: Record<string, unknown> }> {
  const response = await request.post("/mcp", {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-11-25",
    },
    data: { jsonrpc: "2.0", id: 1, method, params },
  });
  const text = await response.text();
  const json = /^data: (?<json>.+)$/mu.exec(text)?.groups?.json ?? text;
  const { result } = JSON.parse(json) as { result: Record<string, unknown> };
  return { status: response.status(), result };
}

/**
 * Calls a tool and reads its text.
 * @param request An API context without cookies.
 * @param token The access token.
 * @param name The tool.
 * @param args Its input.
 * @returns The text, and whether it's an error.
 */
export async function callTool(
  request: APIRequestContext,
  token: string,
  name: string,
  args: object = {},
): Promise<{ text: string; isError: boolean }> {
  const { result } = await mcp(request, token, "tools/call", {
    name,
    arguments: args,
  });
  const content = result.content as { text: string }[];
  return { text: content[0]?.text ?? "", isError: result.isError === true };
}

/**
 * Opens the app's request for access, signing in on the way, and checks the
 * approval page.
 * @param page A signed-out browser page.
 * @returns Nothing.
 */
export async function openConnectPage(page: Page): Promise<void> {
  await page.goto(`/api/auth/oauth2/authorize?${authorizeQuery}`, {
    waitUntil: "networkidle",
  });
  const next = new URL(page.url()).searchParams.get("next") ?? "";
  expect(next).toContain("/admin/connect?");
  await submitAdminSignIn(page, next);
  await page.reload({ waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", { name: "E2E Assistant wants to use" }),
  ).toBeVisible();
  await expectAccessibleInBothThemes(page);
}

/**
 * Runs axe on a page in light and dark mode.
 * @param page The page.
 * @returns Nothing.
 */
export async function expectAccessibleInBothThemes(page: Page): Promise<void> {
  await page.emulateMedia({ colorScheme: "dark" });
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "light" });
  await expectAccessible(page);
}

/**
 * Opens the app's request again, already signed in.
 * @param page The admin's page.
 * @returns Nothing.
 */
export async function askAgain(page: Page): Promise<void> {
  await page.goto(`/api/auth/oauth2/authorize?${authorizeQuery}`, {
    waitUntil: "networkidle",
  });
  await expect(
    page.getByRole("heading", { name: "E2E Assistant wants to use" }),
  ).toBeVisible();
}

/**
 * Allows the app, and trades the code it's sent for a token.
 * @param page The approval page.
 * @param request An API context without cookies.
 * @param more The extra access to tick, by its words on the page.
 * @returns The access token.
 */
export async function allowApp(
  page: Page,
  request: APIRequestContext,
  more: readonly string[] = [],
): Promise<string> {
  for (const label of more) {
    // oxlint-disable-next-line no-await-in-loop -- one click at a time
    await page.getByRole("checkbox", { name: label }).check();
  }
  const returned = page.waitForRequest((r) => r.url().startsWith(callback));
  await page.getByRole("button", { name: "Allow" }).click();
  const code = new URL((await returned).url()).searchParams.get("code") ?? "";
  const tokens = await request.post("/api/auth/oauth2/token", {
    form: {
      grant_type: "authorization_code",
      client_id: "e2e-mcp-client",
      code,
      redirect_uri: callback,
      code_verifier: verifier,
      resource,
    },
  });
  expect(tokens.status()).toBe(200);
  return ((await tokens.json()) as { access_token: string }).access_token;
}
