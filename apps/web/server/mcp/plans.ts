/**
 * Changes a connected app asks for (ADR 0025). Asking saves a plan and
 * changes nothing. Once an admin approves it on the site, the app runs it,
 * and everything it was approved on is checked again first.
 */
import { can } from "@pma/auth";
import {
  claimMcpPlan,
  createMcpPlan,
  finishMcpPlan,
  getMcpPlan,
  type Actor,
  type Db,
  type McpPlan,
  type PlanResult,
  type PlanStep,
} from "@pma/db";

import {
  checkStep,
  planDigest,
  previewStep,
  type CheckedStep,
  type PlanContext,
} from "./plan-preview.ts";
import { redact } from "./redact.ts";
import { ToolError, type CallApi } from "./tool.ts";

/** The most steps one plan can hold, so an admin can read them all. */
export const MAX_STEPS = 10;

/**
 * The admin a connection acts for, as an audit actor.
 * @param context The caller.
 * @returns Their ID and role.
 */
function actor(context: PlanContext): Actor {
  return { id: context.caller.admin.id, role: "admin" };
}

/**
 * Saves changes for an admin to approve. Nothing on the site changes.
 * @param asked The steps.
 * @param context The caller.
 * @returns What to tell the admin.
 */
export async function proposeChanges(
  asked: PlanStep[],
  context: PlanContext,
): Promise<unknown> {
  const checked = asked.map((step) => checkStep(step, context));
  const steps = checked.map(({ tool, input }) => ({ tool: tool.name, input }));
  const preview = await Promise.all(
    checked.map((step) => previewStep(step, context.api)),
  );
  const plan = await createMcpPlan(context.db, {
    clientId: context.caller.clientId,
    actor: actor(context),
    steps,
    digest: await planDigest(steps, preview),
    preview,
    now: context.now(),
  });
  if (!plan) {
    throw new ToolError(
      "Too many changes are already waiting. Ask the admin to answer them first.",
    );
  }
  return {
    status: "waiting for approval",
    planId: plan.id,
    approveAt: `${context.origin}/admin/approvals#${plan.id}`,
    expiresAt: plan.expiresAt,
    next: "Nothing has changed yet. Ask the admin to open approveAt and answer, then call run_approved_change with this planId.",
  };
}

/**
 * Refuses a plan that can't run, saying why. One that already ran gives its
 * saved outcome instead, so a retry never repeats it.
 * @param plan The plan.
 * @param context The caller.
 * @returns The saved outcome, or undefined when it's approved.
 */
function settledOutcome(plan: McpPlan, context: PlanContext): unknown {
  const over = plan.expiresAt <= context.now().toISOString();
  switch (plan.status) {
    case "succeeded":
    case "failed":
      return { status: plan.status, results: plan.results };
    case "running":
      throw new ToolError(
        "This change is already running, or was interrupted. Check the records it affects before asking for it again.",
      );
    case "pending":
      throw new ToolError(
        over
          ? "This change ran out of time. Ask for it again."
          : `This change is still waiting for the admin at ${context.origin}/admin/approvals#${plan.id}`,
      );
    case "approved":
      if (!over) return undefined;
      throw new ToolError(
        "The approval ran out before it was used. Ask for the change again.",
      );
    default:
      throw new ToolError(
        `This change was ${plan.status === "stale" ? "dropped because a record changed" : plan.status}, so it can't run.`,
      );
  }
}

/**
 * Whether the person who approved a plan may still do so.
 * @param plan The plan.
 * @param db The database.
 * @returns True for an admin who isn't suspended.
 */
async function approverStands(plan: McpPlan, db: Db): Promise<boolean> {
  if (!plan.decidedBy) return false;
  const row = await db
    .selectFrom("auth_user")
    .select(["role", "suspended_at as suspendedAt"])
    .where("id", "=", plan.decidedBy)
    .executeTakeFirst();
  return row !== undefined && can(row, "admin:tools");
}

/**
 * Whether the plan is still the one that was approved: the same steps,
 * against records that haven't changed.
 * @param plan The plan.
 * @param steps Its steps, checked again.
 * @param api Calls the API.
 * @returns True when nothing differs.
 */
async function stillMatches(
  plan: McpPlan,
  steps: CheckedStep[],
  api: CallApi,
): Promise<boolean> {
  try {
    const preview = await Promise.all(steps.map((s) => previewStep(s, api)));
    return (await planDigest(plan.steps, preview)) === plan.digest;
  } catch (error) {
    // A record that's gone has changed too.
    if (error instanceof ToolError) return false;
    throw error;
  }
}

/**
 * Runs steps in order, stopping at the first that's refused.
 * @param steps The steps.
 * @param api Calls the API.
 * @returns Each step's outcome.
 */
async function runSteps(
  steps: CheckedStep[],
  api: CallApi,
): Promise<PlanResult[]> {
  const results: PlanResult[] = [];
  for (const { tool, access, input } of steps) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- in the order approved
      const result = (await tool.run(input, api)) ?? { ok: true };
      results.push({
        tool: tool.name,
        ok: true,
        result: redact(access, result),
      });
    } catch (error) {
      const why =
        error instanceof ToolError
          ? error.message
          : "Something went wrong on the site.";
      if (!(error instanceof ToolError)) console.error(error);
      results.push({ tool: tool.name, ok: false, result: why });
      break;
    }
  }
  return results;
}

/**
 * Runs an approved plan, once. Checks again that this app and admin asked
 * for it, that both still have the access, that the approver is still an
 * admin, and that the records haven't changed.
 * @param planId The plan.
 * @param context The caller.
 * @returns Each step's outcome.
 */
export async function runApprovedChange(
  planId: string,
  context: PlanContext,
): Promise<unknown> {
  const { db, caller, api } = context;
  const plan = await getMcpPlan(db, planId);
  if (
    !plan ||
    plan.clientId !== caller.clientId ||
    plan.userId !== caller.admin.id
  ) {
    throw new ToolError("No such change");
  }
  const settled = settledOutcome(plan, context);
  if (settled) return settled;
  const steps = plan.steps.map((step) => checkStep(step, context));
  if (!(await approverStands(plan, db))) {
    throw new ToolError("The person who approved this is no longer an admin");
  }
  const end = { actor: actor(context), now: context.now() };
  if (!(await stillMatches(plan, steps, api))) {
    await finishMcpPlan(db, plan, { ...end, status: "stale", results: [] });
    throw new ToolError(
      "A record changed after this was planned, so nothing was done. Look again, then ask for the change again.",
    );
  }
  if (!(await claimMcpPlan(db, plan.id, context.now()))) {
    throw new ToolError("This change is already running or was cancelled");
  }
  const results = await runSteps(steps, api);
  const status = results.every((r) => r.ok) ? "succeeded" : "failed";
  await finishMcpPlan(db, plan, {
    ...end,
    now: context.now(),
    status,
    results,
  });
  return {
    status,
    results,
    ...(status === "failed" && steps.length > 1
      ? { note: "Steps after the one that failed didn't run." }
      : {}),
  };
}
