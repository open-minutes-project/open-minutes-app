/**
 * The admin MCP server from an app's side: signing in through the browser,
 * calling tools, and losing access once disconnected.
 */
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

import {
  allowApp,
  callTool,
  expectAccessibleInBothThemes,
  mcp,
  openConnectPage,
  resource,
} from "./admin-mcp-helpers.ts";

const clackamasCounty = "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe";

/**
 * Checks what an app without a token can reach.
 * @param app An API context without cookies.
 * @returns Nothing.
 */
async function expectClosedToStrangers(app: APIRequestContext): Promise<void> {
  const refused = await app.post("/mcp", { data: {} });
  expect(refused.status()).toBe(401);
  expect(refused.headers()["www-authenticate"]).toContain(
    "/.well-known/oauth-protected-resource/mcp",
  );
  const metadata = await app.get("/.well-known/oauth-protected-resource/mcp");
  expect(await metadata.json()).toMatchObject({ resource });
  const create = await app.post("/api/auth/oauth2/create-client");
  expect(create.status()).toBe(404);
}

/**
 * Checks that every tool that needs no input answers.
 * @param app An API context without cookies.
 * @param token The access token.
 * @returns Nothing.
 */
async function expectLookupsWork(
  app: APIRequestContext,
  token: string,
): Promise<void> {
  const { result } = await mcp(app, token, "tools/list");
  const tools = result.tools as {
    name: string;
    annotations: { readOnlyHint: boolean };
    inputSchema: { required?: string[] };
  }[];
  expect(tools.map((t) => t.name)).toContain("start_backfill");
  const lookups = tools
    .filter((t) => t.annotations.readOnlyHint && !t.inputSchema.required)
    .map((t) => t.name);
  expect(lookups).toContain("list_review_queue");
  const failed = await Promise.all(
    lookups.map(async (name) => {
      const { isError, text } = await callTool(app, token, name);
      return isError ? [`${name}: ${text}`] : [];
    }),
  );
  expect(failed.flat()).toEqual([]);
}

/**
 * Adds a public body and edits it, checking a refusal on the way.
 * @param app An API context without cookies.
 * @param token The access token.
 * @returns Nothing.
 */
async function expectEditsWork(
  app: APIRequestContext,
  token: string,
): Promise<void> {
  const name = `Assistant Test Board ${Date.now()}`;
  const input = {
    jurisdictionId: clackamasCounty,
    name,
    classification: "board",
  };
  const added = await callTool(app, token, "add_body", input);
  expect(added).toMatchObject({ isError: false });
  const { id } = JSON.parse(added.text) as { id: string };
  expect(await callTool(app, token, "add_body", input)).toEqual({
    text: "This place already has a body with that name",
    isError: true,
  });
  await callTool(app, token, "update_body", {
    id,
    description: "Added by an app",
    // Dissolved, so it stays out of other specs' lists.
    dissolutionDate: "2020",
  });
  const body = await callTool(app, token, "get_body", { id });
  expect(JSON.parse(body.text)).toMatchObject({
    editable: { name, description: "Added by an app" },
  });
}

/**
 * Disconnects the app from its page.
 * @param page The signed-in admin page.
 * @returns Nothing.
 */
async function disconnectApp(page: Page): Promise<void> {
  await page.goto("/admin/connections", { waitUntil: "networkidle" });
  await expect(page.getByTestId("mcp-url")).toHaveText(resource);
  await expectAccessibleInBothThemes(page);
  await page.getByRole("button", { name: "Disconnect E2E Assistant" }).click();
  await expect(page.getByText("Disconnected E2E Assistant.")).toBeVisible();
}

test("an app connects, uses the admin tools, and is disconnected", async ({
  page,
  playwright,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const app = await playwright.request.newContext({ baseURL });
  await expectClosedToStrangers(app);
  await openConnectPage(page);
  const token = await allowApp(page, app);
  const headers = { authorization: `Bearer ${token}` };

  // The token works at the MCP server and nowhere else.
  const direct = await app.get("/api/admin/people", { headers });
  expect(direct.status()).toBe(401);

  await expectLookupsWork(app, token);
  await expectEditsWork(app, token);

  await disconnectApp(page);
  const after = await app.post("/mcp", { headers, data: {} });
  expect(after.status()).toBe(401);
  await app.dispose();
});
