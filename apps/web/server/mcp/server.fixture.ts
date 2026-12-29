/** A connected app with a real database and a pretend site, for tests. */
import type { SessionUser } from "@pma/auth";
import { MCP_ACCESS, type McpAccess } from "@pma/auth/mcp";
import { decideMcpPlan, getMcpPlan } from "@pma/db";
import type { TestDatabase } from "@pma/db/testing";

import { runApprovedChange } from "./plans.ts";
import { runTool, type ServerContext } from "./server.ts";
import type { ApiRequest } from "./tool.ts";
import { adminTools } from "./tools.ts";

const admin = { id: "admin", role: "admin" } as SessionUser;

/** A connected app under test. */
export interface TestApp {
  context: ServerContext;
  /** Requests made as the admin. */
  asAdmin: ApiRequest[];
  /** Requests made as a visitor. */
  asVisitor: ApiRequest[];
  /** What each path answers; others answer `{}`. */
  answers: Record<string, unknown>;
}

/**
 * Connects an app.
 * @param testDb The database.
 * @param access What it may do; everything by default.
 * @returns The app.
 */
export function testApp(
  testDb: TestDatabase,
  access: readonly McpAccess[] = MCP_ACCESS,
): TestApp {
  const app: Omit<TestApp, "context"> = {
    asAdmin: [],
    asVisitor: [],
    answers: {},
  };
  const record = (log: ApiRequest[]) => (request: ApiRequest) => {
    log.push(request);
    return Promise.resolve(app.answers[request.path] ?? {});
  };
  return Object.assign(app, {
    context: {
      caller: { admin, clientId: "client", access: new Set(access) },
      db: testDb.db,
      api: record(app.asAdmin),
      publicApi: record(app.asVisitor),
      origin: "https://example.org",
      now: () => new Date("2026-12-28T12:00:00.000Z"),
    },
  });
}

/**
 * Calls a tool as the app would.
 * @param app The app.
 * @param name The tool.
 * @param input Its input.
 * @returns Its answer, and every block of text.
 */
export async function use(app: TestApp, name: string, input: object = {}) {
  const tool = adminTools.find((t) => t.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  const { content } = await runTool(tool, input, app.context);
  const texts = content.map((c) => (c.type === "text" ? c.text : ""));
  return {
    value: JSON.parse(texts[0] ?? "null") as Record<string, unknown>,
    texts,
  };
}

/**
 * Adds the admin the app acts for.
 * @param testDb The database.
 * @returns Nothing.
 */
export async function addAdmin(testDb: TestDatabase): Promise<void> {
  await testDb.d1
    .prepare(
      "INSERT INTO auth_user (id, name, email, email_verified, role, created_at, updated_at) VALUES ('admin', 'Owner', 'owner@example.org', 1, 'admin', '2026-01-01', '2026-01-01')",
    )
    .run();
}

/**
 * Approves a plan on the site.
 * @param app The app that asked.
 * @param planId The plan.
 * @returns Nothing.
 */
export async function approve(app: TestApp, planId: string): Promise<void> {
  const { db, now } = app.context;
  const plan = await getMcpPlan(db, planId);
  const decided = await decideMcpPlan(db, planId, {
    approve: true,
    digest: plan?.digest ?? "",
    actor: { id: "admin", role: "admin" },
    now: now(),
  });
  if (!decided) throw new Error("not approved");
}

/**
 * Runs an approved plan as the app would.
 * @param app The app.
 * @param planId The plan.
 * @returns The outcome.
 */
export function runPlan(app: TestApp, planId: string): Promise<unknown> {
  return runApprovedChange(planId, { ...app.context, tools: adminTools });
}
