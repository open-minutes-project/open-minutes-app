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
  askAgain,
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
 * Lists the tools an app is offered.
 * @param app An API context without cookies.
 * @param token The access token.
 * @returns The tools.
 */
async function listTools(app: APIRequestContext, token: string) {
  const { result } = await mcp(app, token, "tools/list");
  return result.tools as {
    name: string;
    annotations: { readOnlyHint: boolean };
    inputSchema: { required?: string[] };
  }[];
}

/**
 * Checks that an app allowed nothing extra can only read public records.
 * @param app An API context without cookies.
 * @param token The access token.
 * @returns Nothing.
 */
async function expectOnlyResearch(
  app: APIRequestContext,
  token: string,
): Promise<void> {
  const tools = await listTools(app, token);
  expect(tools.map((t) => t.name)).toContain("search_records");
  expect(tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
  expect(tools.map((t) => t.name)).not.toContain("get_overview");
  const place = await callTool(app, token, "get_place", {
    id: clackamasCounty,
  });
  expect(place).toMatchObject({ isError: false });
  const refused = await mcp(app, token, "tools/call", {
    name: "add_body",
    arguments: {},
  });
  expect(refused.result?.isError ?? true).toBe(true);
}

/**
 * Checks that every look-up that needs no input answers.
 * @param app An API context without cookies.
 * @param token The access token.
 * @returns Nothing.
 */
async function expectLookupsWork(
  app: APIRequestContext,
  token: string,
): Promise<void> {
  const tools = await listTools(app, token);
  expect(tools.map((t) => t.name)).toContain("run_approved_change");
  // Not ticked, so not offered.
  expect(tools.map((t) => t.name)).not.toContain("delete_press_item");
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
 * Asks for a new public body, which must wait for an answer.
 * @param app An API context without cookies.
 * @param token The access token.
 * @param name The body's name.
 * @returns The plan's ID.
 */
async function askForBody(
  app: APIRequestContext,
  token: string,
  name: string,
): Promise<string> {
  const asked = await callTool(app, token, "add_body", {
    jurisdictionId: clackamasCounty,
    name,
    classification: "board",
  });
  expect(asked).toMatchObject({ isError: false });
  const { planId } = JSON.parse(asked.text) as { planId: string };
  const early = await callTool(app, token, "run_approved_change", { planId });
  expect(early.isError).toBe(true);
  expect(early.text).toContain("still waiting");
  return planId;
}

/**
 * Asks for a change, answers it on the site, and runs it.
 * @param page The signed-in admin page.
 * @param app An API context without cookies.
 * @param token The access token.
 * @returns Nothing.
 */
async function expectChangesNeedApproval(
  page: Page,
  app: APIRequestContext,
  token: string,
): Promise<void> {
  const name = `Assistant Test Board ${Date.now()}`;
  const planId = await askForBody(app, token, name);
  await page.goto("/admin/approvals", { waitUntil: "networkidle" });
  const waiting = page.locator(`[id="${planId}"]`);
  await expect(waiting).toContainText(name);
  await expect(waiting).toContainText("Clackamas County");
  await expect(waiting).toContainText("Visitors will see this change.");
  await expectAccessibleInBothThemes(page);
  await waiting.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved. Tell the app")).toBeVisible();

  const run = await callTool(app, token, "run_approved_change", { planId });
  expect(run).toMatchObject({ isError: false });
  // Running it again repeats nothing.
  const again = await callTool(app, token, "run_approved_change", { planId });
  expect(again.text).toBe(run.text);

  const { results } = JSON.parse(run.text) as {
    results: { result: { id: string } }[];
  };
  const id = results[0]?.result.id;
  // Dissolved, so it stays out of other specs' lists.
  const tidy = await page.request.get(`/api/admin/bodies/${id}`);
  const fields = (await tidy.json()) as object;
  const dissolved = await page.request.put(`/api/admin/bodies/${id}`, {
    data: { ...fields, dissolutionDate: "2020" },
  });
  expect(dissolved.ok()).toBe(true);

  const rejected = await askForBody(app, token, `${name} Again`);
  await page.reload({ waitUntil: "networkidle" });
  await page
    .locator(`[id="${rejected}"]`)
    .getByRole("button", { name: "Reject" })
    .click();
  await expect(page.getByText("Rejected. Nothing was changed.")).toBeVisible();
  const refused = await callTool(app, token, "run_approved_change", {
    planId: rejected,
  });
  expect(refused.isError).toBe(true);
}

/**
 * Asks to edit two meetings at once, and checks the page says which meetings
 * and what changes.
 * @param page The signed-in admin page.
 * @param app An API context without cookies.
 * @param token The access token.
 * @returns Nothing.
 */
async function expectEditsReadPlainly(
  page: Page,
  app: APIRequestContext,
  token: string,
): Promise<void> {
  const ids = [
    "meeting_01mayvkdtffqxbr6twtqj0dx3d",
    "meeting_01mazj9dpbfqztrmz4hnq1853g",
  ];
  const asked = await callTool(app, token, "plan_changes", {
    steps: ids.map((id) => ({
      tool: "update_meeting",
      input: { id, time: "17:15" },
    })),
  });
  expect(asked).toMatchObject({ isError: false });
  const { planId } = JSON.parse(asked.text) as { planId: string };
  await page.goto("/admin/approvals", { waitUntil: "networkidle" });
  const waiting = page.locator(`[id="${planId}"]`);
  await expect(
    waiting.getByRole("heading", { name: "Edit 2 meetings" }),
  ).toBeVisible();
  const first = waiting.getByRole("link", { name: "City Council - Dec 01" });
  await expect(first).toHaveAttribute("href", new RegExp(ids[0]!, "u"));
  await expect(waiting).toContainText("December 1, 2026");
  await expect(waiting).toContainText("6:00 PM");
  await expect(waiting).toContainText("5:15 PM");
  await expect(waiting).not.toContainText(ids[0]!);
  await expect(waiting.getByText("Visitors will see")).toHaveCount(1);
  await expect(waiting).not.toContainText("Can't be undone");
  await expectAccessibleInBothThemes(page);
  await waiting.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("Rejected. Nothing was changed.")).toBeVisible();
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

test("an app reads by default, asks for changes, and is disconnected", async ({
  page,
  playwright,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const app = await playwright.request.newContext({ baseURL });
  await expectClosedToStrangers(app);
  await openConnectPage(page);
  await expectOnlyResearch(app, await allowApp(page, app));
  // More access takes asking the admin again.
  await askAgain(page);
  const token = await allowApp(page, app, [
    "The state of sources",
    "Source settings",
    "Requests, suggestions",
    "Edit places",
  ]);
  const headers = { authorization: `Bearer ${token}` };

  // The token works at the MCP server and nowhere else.
  const direct = await app.get("/api/admin/people", { headers });
  expect(direct.status()).toBe(401);

  await expectLookupsWork(app, token);
  await expectChangesNeedApproval(page, app, token);
  await expectEditsReadPlainly(page, app, token);

  await disconnectApp(page);
  const after = await app.post("/mcp", { headers, data: {} });
  expect(after.status()).toBe(401);
  await app.dispose();
});
