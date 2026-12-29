/** Reading the changes MCP clients ask for (ADR 0025). */
import type { Db } from "./index.ts";
import type { McpPlanStatus } from "./schema-auth.ts";

/** One step: a tool and its checked input. */
export interface PlanStep {
  tool: string;
  input: Record<string, unknown>;
}

/** A record a step affects, at the version it was planned against. */
export interface PlanTarget {
  /** Its TypeID, or a word such as `new` or `site`. */
  id: string;
  label: string;
  /** The record's own name, when it has one. */
  name?: string;
  /** Its page on the site. */
  path?: string;
  /** For a meeting: whose it is, when it's known, and when it starts. */
  meeting?: {
    bodyName?: string;
    placeName?: string;
    startAt: string;
    timeZone: string;
  };
  /** SHA-256 of the parts of the record that matter; null for a new one. */
  version: string | null;
}

/** One field a step sets. */
export interface PlanField {
  name: string;
  /** Left out when there's no current value to compare. */
  before?: unknown;
  after: unknown;
}

/** What the approval page shows for one step. */
export interface PlanPreview {
  tool: string;
  title: string;
  targets: PlanTarget[];
  fields: PlanField[];
  /** Whether visitors will see these words. */
  public: boolean;
  /** Background work it starts, in words. */
  jobs: string | null;
  /** What can't be undone, in words. */
  irreversible: string | null;
  /** The limit on what it can cost, in words. */
  cost: string | null;
  /** Anything else to know, in words. Missing from plans made before it. */
  note?: string | null;
}

/** How one step went. */
export interface PlanResult {
  tool: string;
  ok: boolean;
  /** The API's answer, or why it was refused. */
  result: unknown;
}

/** A plan with its JSON read. */
export interface McpPlan {
  id: string;
  clientId: string;
  userId: string;
  steps: PlanStep[];
  digest: string;
  preview: PlanPreview[];
  status: McpPlanStatus;
  createdAt: string;
  expiresAt: string;
  decidedBy: string | null;
  results: PlanResult[] | null;
}

/** A plan as the approvals page lists it. */
export type McpPlanRow = McpPlan & {
  clientName: string | null;
  requestedBy: string;
  approvedBy: string | null;
};

const columns = [
  "p.id",
  "p.client_id",
  "p.user_id",
  "p.steps",
  "p.digest",
  "p.preview",
  "p.status",
  "p.created_at",
  "p.expires_at",
  "p.decided_by",
  "p.results",
] as const;

/** A plan's stored columns. */
interface StoredPlan {
  id: string;
  client_id: string;
  user_id: string;
  steps: string;
  digest: string;
  preview: string;
  status: McpPlanStatus;
  created_at: string;
  expires_at: string;
  decided_by: string | null;
  results: string | null;
}

/**
 * Reads a stored plan.
 * @param row Its columns.
 * @returns The plan.
 */
function toPlan(row: StoredPlan): McpPlan {
  return {
    id: row.id,
    clientId: row.client_id,
    userId: row.user_id,
    steps: JSON.parse(row.steps) as PlanStep[],
    digest: row.digest,
    preview: JSON.parse(row.preview) as PlanPreview[],
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    decidedBy: row.decided_by,
    results: row.results ? (JSON.parse(row.results) as PlanResult[]) : null,
  };
}

/**
 * Loads one plan.
 * @param db The database.
 * @param id The plan.
 * @returns It, or undefined.
 */
export async function getMcpPlan(
  db: Db,
  id: string,
): Promise<McpPlan | undefined> {
  const row = await db
    .selectFrom("mcp_plan as p")
    .select(columns)
    .where("p.id", "=", id)
    .executeTakeFirst();
  return row && toPlan(row);
}

/**
 * Plans for the approvals page: those waiting, or the latest that aren't.
 * @param db The database.
 * @param waiting Which to list.
 * @param now The time.
 * @returns At most 50 plans; waiting ones oldest first.
 */
export async function listMcpPlans(
  db: Db,
  waiting: boolean,
  now: Date,
): Promise<McpPlanRow[]> {
  const time = now.toISOString();
  const rows = await db
    .selectFrom("mcp_plan as p")
    .innerJoin("auth_user as u", "u.id", "p.user_id")
    .leftJoin("auth_user as d", "d.id", "p.decided_by")
    .leftJoin("auth_oauth_client as c", "c.client_id", "p.client_id")
    .select(columns)
    .select([
      "c.name as client_name",
      "u.name as requested_by",
      "d.name as approved_by",
    ])
    .where((eb) => {
      const open = eb.and([
        eb("p.status", "=", "pending"),
        eb("p.expires_at", ">", time),
      ]);
      return waiting ? open : eb.not(open);
    })
    .orderBy("p.created_at", waiting ? "asc" : "desc")
    .limit(50)
    .execute();
  return rows.map((row) =>
    Object.assign(toPlan(row), {
      clientName: row.client_name,
      requestedBy: row.requested_by,
      approvedBy: row.approved_by,
    }),
  );
}
