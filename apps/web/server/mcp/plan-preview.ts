/** Checking the steps of a plan and describing them for the admin (ADR 0025). */
import type { McpAccess, McpCaller } from "@pma/auth/mcp";
import type { Db, PlanField, PlanPreview, PlanStep, PlanTarget } from "@pma/db";

import { policyOf, type ChangePolicy, type TargetRead } from "./policy.ts";
import { ToolError, type AdminTool, type CallApi } from "./tool.ts";

/** What handling an app's changes needs. */
export interface PlanContext {
  db: Db;
  caller: McpCaller;
  /** Calls the API as the admin. */
  api: CallApi;
  /** Every tool. */
  tools: readonly AdminTool[];
  /** The site's origin, for the link to the approvals page. */
  origin: string;
  now: () => Date;
}

/** A step with its tool and rules. */
export interface CheckedStep {
  tool: AdminTool;
  access: McpAccess;
  change: ChangePolicy;
  input: Record<string, unknown>;
}

/**
 * Writes JSON with every object's keys in order, so equal values always give
 * equal text.
 * @param value JSON.
 * @returns The text.
 */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).toSorted(([a], [b]) => (a < b ? -1 : 1)),
        )
      : item,
  );
}

/**
 * SHA-256 of some JSON.
 * @param value JSON.
 * @returns The digest, hex.
 */
async function digestOf(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonical(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * The digest an approval is for: the steps, and the versions of the records
 * they were planned against.
 * @param steps The steps.
 * @param preview Their preview.
 * @returns The digest.
 */
export function planDigest(steps: PlanStep[], preview: PlanPreview[]) {
  return digestOf({ steps, targets: preview.map((p) => p.targets) });
}

/**
 * Checks one step's tool, access and input.
 * @param step The step.
 * @param context The caller and tools.
 * @returns The step, ready to plan or run.
 */
export function checkStep(step: PlanStep, context: PlanContext): CheckedStep {
  const tool = context.tools.find((t) => t.name === step.tool);
  const policy = tool && policyOf(tool.name, tool.effect);
  if (!tool || !policy?.change) {
    throw new ToolError(`${step.tool} isn't a change this server offers`);
  }
  if (!context.caller.access.has(policy.access)) {
    throw new ToolError(needsAccess(tool.name, policy.access));
  }
  const parsed = tool.input.safeParse(step.input);
  if (!parsed.success) {
    throw new ToolError(
      `${tool.name}: ${parsed.error.issues
        .map((i) => `${i.path.join(".")} ${i.message}`.trim())
        .join("; ")}`,
    );
  }
  return {
    tool,
    access: policy.access,
    change: policy.change,
    input: parsed.data,
  };
}

/**
 * Says how to get access a connection lacks.
 * @param tool The tool.
 * @param access What it needs.
 * @returns The explanation.
 */
export function needsAccess(tool: string, access: McpAccess): string {
  return `${tool} needs the "${access}" access, which the admin hasn't allowed. They can disconnect this app under Connected apps on the site, connect it again and allow it.`;
}

/**
 * What a record calls itself.
 * @param state Its current state.
 * @returns Its name, or undefined.
 */
function nameOf(state: unknown): string | undefined {
  const { name, title, headline } = (state ?? {}) as Record<string, unknown>;
  const own = name ?? title ?? headline;
  return typeof own === "string" && own ? own : undefined;
}

/**
 * What helps an admin recognize a record: its page and, for a meeting, whose
 * it is and when.
 * @param answer The API's whole answer.
 * @returns The parts the answer has.
 */
function whereabouts(answer: unknown): Pick<PlanTarget, "path" | "meeting"> {
  const whole = answer as Record<string, unknown>;
  // The transcription route keeps the meeting's details one level down.
  const { path, startAt, timeZone, bodyName, placeName } = (whole.meeting ??
    whole) as Record<string, unknown>;
  return {
    ...(typeof path === "string" && path.startsWith("/") ? { path } : {}),
    ...(typeof startAt === "string" && typeof timeZone === "string"
      ? {
          meeting: {
            ...(typeof bodyName === "string" ? { bodyName } : {}),
            ...(typeof placeName === "string" ? { placeName } : {}),
            startAt,
            timeZone,
          },
        }
      : {}),
  };
}

/**
 * Reads a record a step affects.
 * @param target How to read it.
 * @param api Calls the API.
 * @returns The record at its current version, and the whole answer.
 */
async function readTarget(
  target: TargetRead,
  api: CallApi,
): Promise<{ target: PlanTarget; answer: unknown }> {
  const { id, label, read, pick } = target;
  if (!read) return { target: { id, label, version: null }, answer: null };
  const answer = await api(read);
  const state = pick ? pick(answer) : answer;
  if (state === undefined || state === null) {
    throw new ToolError(`${label} ${id} wasn't found`);
  }
  const name = nameOf(state);
  return {
    target: {
      id,
      label: name ? `${label}: ${name}` : label,
      ...(name ? { name } : {}),
      ...whereabouts(answer),
      version: await digestOf(state),
    },
    answer,
  };
}

/**
 * Describes one step for the admin.
 * @param step The step.
 * @param api Calls the API.
 * @returns The preview.
 */
export async function previewStep(
  step: CheckedStep,
  api: CallApi,
): Promise<PlanPreview> {
  const { tool, change, input } = step;
  const found = await Promise.all(
    change.targets(input).map((target) => readTarget(target, api)),
  );
  const [first] = found;
  const current =
    change.current && first?.answer ? change.current(first.answer) : {};
  const fields = Object.entries(input)
    .filter(([name, value]) => name !== "id" && value !== undefined)
    .map(([name, after]): PlanField =>
      name in current
        ? { name, before: current[name], after }
        : { name, after },
    );
  return {
    tool: tool.name,
    title: tool.title,
    targets: found.map((f) => f.target),
    fields,
    public: change.public,
    jobs: change.jobs ?? null,
    irreversible: change.irreversible ?? null,
    cost: change.cost ?? null,
    note: change.note ?? null,
  };
}
