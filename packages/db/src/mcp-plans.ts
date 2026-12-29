/**
 * Changes that MCP clients ask for (ADR 0025). A plan holds the exact steps,
 * waits for an admin, and runs at most once. Each move is a conditional
 * update, so two requests can't both approve or run one.
 */
import { buildAuditEvent, type Actor } from "./audit.ts";
import type { Db } from "./index.ts";
import {
  getMcpPlan,
  type McpPlan,
  type PlanPreview,
  type PlanResult,
  type PlanStep,
} from "./mcp-plan-read.ts";
import { newTypeId } from "./typeid.ts";

/** How long a plan waits for an answer. */
export const PLAN_WAIT_MS = 60 * 60 * 1000;

/** How long an approval can be used. */
export const PLAN_APPROVAL_MS = 15 * 60 * 1000;

/** Plans one admin's connections may have waiting at once. */
export const MAX_WAITING_PLANS = 20;

/** What a plan event records besides the plan itself. */
interface PlanEvent {
  action:
    | "mcp.propose"
    | "mcp.approve"
    | "mcp.reject"
    | "mcp.run"
    | "mcp.stale";
  actor: Actor;
  outcome: string;
  now: string;
}

/**
 * Records a move in the restricted audit trail: the client, both admins, the
 * tools and the records affected. Inputs stay on the plan, out of the trail.
 * @param db The database.
 * @param plan The plan.
 * @param event What happened.
 * @returns Nothing.
 */
export async function recordPlanEvent(
  db: Db,
  plan: McpPlan,
  event: PlanEvent,
): Promise<void> {
  await db.executeQuery(
    buildAuditEvent(db, {
      actor: event.actor,
      action: event.action,
      targetId: plan.id,
      after: {
        clientId: plan.clientId,
        requestedBy: plan.userId,
        approvedBy: plan.decidedBy,
        tools: plan.steps.map((step) => step.tool),
        targets: plan.preview.flatMap((p) => p.targets.map((t) => t.id)),
        outcome: event.outcome,
      },
      now: event.now,
    }),
  );
}

/**
 * How many plans an admin has waiting.
 * @param db The database.
 * @param userId The admin.
 * @param now The time.
 * @returns The count.
 */
async function countWaiting(
  db: Db,
  userId: string,
  now: string,
): Promise<number> {
  const { n } = await db
    .selectFrom("mcp_plan")
    .select((eb) => eb.fn.countAll<number>().as("n"))
    .where("user_id", "=", userId)
    .where("status", "=", "pending")
    .where("expires_at", ">", now)
    .executeTakeFirstOrThrow();
  return Number(n);
}

/**
 * Stores a new plan.
 * @param db The database.
 * @param plan The plan.
 * @returns Nothing.
 */
async function insertPlan(db: Db, plan: McpPlan): Promise<void> {
  await db
    .insertInto("mcp_plan")
    .values({
      id: plan.id,
      client_id: plan.clientId,
      user_id: plan.userId,
      steps: JSON.stringify(plan.steps),
      digest: plan.digest,
      preview: JSON.stringify(plan.preview),
      created_at: plan.createdAt,
      expires_at: plan.expiresAt,
      decided_by: null,
      decided_at: null,
      finished_at: null,
      results: null,
    })
    .execute();
}

/**
 * Saves a plan to wait for an admin.
 * @param db The database.
 * @param input The client, the admin it acts for, and the steps.
 * @param input.clientId The client.
 * @param input.actor The admin whose connection asked.
 * @param input.steps The steps.
 * @param input.digest Their digest.
 * @param input.preview What the approval page shows.
 * @param input.now The time.
 * @returns The plan; undefined when too many are waiting already.
 */
export async function createMcpPlan(
  db: Db,
  input: {
    clientId: string;
    actor: Actor;
    steps: PlanStep[];
    digest: string;
    preview: PlanPreview[];
    now: Date;
  },
): Promise<McpPlan | undefined> {
  const now = input.now.toISOString();
  if ((await countWaiting(db, input.actor.id, now)) >= MAX_WAITING_PLANS) {
    return undefined;
  }
  const plan: McpPlan = {
    id: newTypeId("mcp_plan"),
    clientId: input.clientId,
    userId: input.actor.id,
    steps: input.steps,
    digest: input.digest,
    preview: input.preview,
    status: "pending",
    createdAt: now,
    expiresAt: new Date(input.now.getTime() + PLAN_WAIT_MS).toISOString(),
    decidedBy: null,
    results: null,
  };
  await insertPlan(db, plan);
  await recordPlanEvent(db, plan, {
    action: "mcp.propose",
    actor: input.actor,
    outcome: "waiting",
    now,
  });
  return plan;
}

/**
 * Approves or rejects a waiting plan. An approval works once, for
 * {@link PLAN_APPROVAL_MS}.
 * @param db The database.
 * @param id The plan.
 * @param decision The admin's answer.
 * @param decision.approve Whether to allow it.
 * @param decision.digest The digest of the plan the admin was shown.
 * @param decision.actor The admin.
 * @param decision.now The time.
 * @returns The plan; undefined if it's no longer waiting, or isn't the one
 *   that was shown.
 */
export async function decideMcpPlan(
  db: Db,
  id: string,
  decision: { approve: boolean; digest: string; actor: Actor; now: Date },
): Promise<McpPlan | undefined> {
  const now = decision.now.toISOString();
  const until = new Date(decision.now.getTime() + PLAN_APPROVAL_MS);
  const changed = await db
    .updateTable("mcp_plan")
    .set({
      status: decision.approve ? "approved" : "rejected",
      decided_by: decision.actor.id,
      decided_at: now,
      ...(decision.approve
        ? { expires_at: until.toISOString() }
        : { finished_at: now }),
    })
    .where("id", "=", id)
    .where("digest", "=", decision.digest)
    .where("status", "=", "pending")
    .where("expires_at", ">", now)
    .returning("id")
    .executeTakeFirst();
  const plan = changed && (await getMcpPlan(db, id));
  if (!plan) return undefined;
  await recordPlanEvent(db, plan, {
    action: decision.approve ? "mcp.approve" : "mcp.reject",
    actor: decision.actor,
    outcome: plan.status,
    now,
  });
  return plan;
}

/**
 * Takes an approved plan to run it, using up its approval.
 * @param db The database.
 * @param id The plan.
 * @param now The time.
 * @returns True for the one caller that may run it.
 */
export async function claimMcpPlan(
  db: Db,
  id: string,
  now: Date,
): Promise<boolean> {
  const row = await db
    .updateTable("mcp_plan")
    .set({ status: "running" })
    .where("id", "=", id)
    .where("status", "=", "approved")
    .where("expires_at", ">", now.toISOString())
    .returning("id")
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * Saves how a plan ended.
 * @param db The database.
 * @param plan The plan.
 * @param end The outcome.
 * @param end.status `succeeded`, `failed`, or `stale` when a record changed
 *   after it was planned.
 * @param end.results Each step's outcome.
 * @param end.actor The admin whose connection ran it.
 * @param end.now The time.
 * @returns Nothing.
 */
export async function finishMcpPlan(
  db: Db,
  plan: McpPlan,
  end: {
    status: "succeeded" | "failed" | "stale";
    results: PlanResult[];
    actor: Actor;
    now: Date;
  },
): Promise<void> {
  const now = end.now.toISOString();
  await db
    .updateTable("mcp_plan")
    .set({
      status: end.status,
      results: JSON.stringify(end.results),
      finished_at: now,
    })
    .where("id", "=", plan.id)
    .where("status", "=", end.status === "stale" ? "approved" : "running")
    .execute();
  await recordPlanEvent(db, plan, {
    action: end.status === "stale" ? "mcp.stale" : "mcp.run",
    actor: end.actor,
    outcome: end.status,
    now,
  });
}
