/**
 * Creating, claiming and finishing durable background job runs (issue #114).
 * Reads and list queries live in job-run-queries.ts.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { Kysely, type CompiledQuery } from "kysely";
import { D1Dialect } from "kysely-d1";

import { buildAuditEvent } from "./audit.ts";
import type { Db } from "./index.ts";
import {
  ACTIVE_JOB_STATUSES,
  ActiveJobRunError,
  TERMINAL_JOB_STATUSES,
  isActiveJobRunConflict,
  type CompleteJobRun,
  type FailJobRun,
  type JobClaim,
  type JobSummary,
  type NewJobRun,
} from "./job-run-types.ts";
import type { Database } from "./schema.ts";
import { newTypeId } from "./typeid.ts";

/**
 * Rejects creation inputs that would break the model.
 * @param input The proposed run.
 * @returns Nothing.
 */
function validateNewJobRun(input: NewJobRun): void {
  if (input.dedupKey === "") {
    throw new Error("A job run's deduplication key is required");
  }
  if (input.trigger === "manual" && !input.requestedBy) {
    throw new Error("A manual job run needs a requesting admin");
  }
  if (input.trigger === "schedule" && input.requestedBy) {
    throw new Error("A scheduled job run cannot have a requesting admin");
  }
  if (input.retryOf && !input.requestedBy) {
    throw new Error("A retry needs a requesting admin");
  }
}

/**
 * Builds the audit event for a manual run.
 * @param db The database.
 * @param id The new job run.
 * @param input The run.
 * @returns The insert statement.
 */
function buildCreationAudit(
  db: Db,
  id: string,
  input: NewJobRun,
): CompiledQuery {
  return buildAuditEvent(db, {
    actor: input.requestedBy!,
    action: "job_run.create",
    targetId: id,
    after: {
      kind: input.kind,
      targetId: input.targetId ?? null,
      ...(input.retryOf ? { retryOf: input.retryOf } : {}),
    },
    now: input.queuedAt,
  });
}

/**
 * Records a retry on the run it retried, so both histories link.
 * @param db The database.
 * @param id The new job run.
 * @param input The new run's input.
 * @param retryOf The run it retried.
 * @returns The insert statement.
 */
function buildRetryAudit(
  db: Db,
  id: string,
  input: NewJobRun,
  retryOf: string,
): CompiledQuery {
  return buildAuditEvent(db, {
    actor: input.requestedBy!,
    action: "job_run.retry",
    targetId: retryOf,
    after: { retryRunId: id },
    now: input.queuedAt,
  });
}

/**
 * Builds the statements that create a run and, for a manual request, its
 * audit event. Run both in one D1 batch with createJobRun.
 * @param db The database.
 * @param input The run.
 * @returns Its ID and compiled statements.
 */
export function buildCreateJobRun(
  db: Db,
  input: NewJobRun,
): { id: string; statements: CompiledQuery[] } {
  validateNewJobRun(input);
  const id = newTypeId("job_run");
  const status = input.status ?? "queued";
  const startedAt =
    status === "running" ? (input.startedAt ?? input.queuedAt) : null;
  const statements: CompiledQuery[] = [
    db
      .insertInto("job_run")
      .values({
        id,
        kind: input.kind,
        status,
        trigger: input.trigger,
        target_id: input.targetId ?? null,
        requested_by: input.requestedBy?.id ?? null,
        import_run_id: input.importRunId ?? null,
        dedup_key: input.dedupKey,
        summary: JSON.stringify(input.summary ?? {}),
        error: null,
        queued_at: input.queuedAt,
        started_at: startedAt,
        finished_at: null,
      })
      .compile(),
  ];
  if (input.requestedBy) statements.push(buildCreationAudit(db, id, input));
  if (input.retryOf)
    statements.push(buildRetryAudit(db, id, input, input.retryOf));
  return { id, statements };
}

/**
 * Creates a run, including its audit event for a manual request, in one D1
 * batch. An active deduplication key throws ActiveJobRunError.
 * @param database The D1 binding.
 * @param input The run.
 * @returns The new run's ID.
 */
export async function createJobRun(
  database: D1Database,
  input: NewJobRun,
): Promise<string> {
  const db = new Kysely<Database>({
    dialect: new D1Dialect({ database }),
  });
  const { id, statements } = buildCreateJobRun(db, input);
  try {
    await database.batch(
      statements.map((statement) =>
        database
          .prepare(statement.sql)
          .bind(...(statement.parameters as unknown[])),
      ),
    );
  } catch (error) {
    if (isActiveJobRunConflict(error)) {
      throw new ActiveJobRunError(input.dedupKey);
    }
    throw error;
  }
  return id;
}

/**
 * Claims a queued run for processing. A terminal run is never moved back to
 * active; an already-running run is returned as running so a queue retry can
 * finish work interrupted by a Worker failure.
 * @param db The database.
 * @param id The run.
 * @param at When the claim happened.
 * @returns The resulting claim state.
 */
export async function claimJobRun(
  db: Db,
  id: string,
  at: string,
): Promise<JobClaim> {
  const existing = await db
    .selectFrom("job_run")
    .select("status")
    .where("id", "=", id)
    .executeTakeFirst();
  if (!existing) return "missing";
  if (TERMINAL_JOB_STATUSES.includes(existing.status)) return "terminal";
  if (existing.status === "running") return "running";

  const result = await db
    .updateTable("job_run")
    .set({ status: "running", started_at: at })
    .where("id", "=", id)
    .where("status", "=", "queued")
    .executeTakeFirst();
  if (Number(result.numUpdatedRows) > 0) return "claimed";

  const current = await db
    .selectFrom("job_run")
    .select("status")
    .where("id", "=", id)
    .executeTakeFirst();
  if (!current) return "missing";
  return TERMINAL_JOB_STATUSES.includes(current.status)
    ? "terminal"
    : "running";
}

/** Optional update columns for a job's aggregate summary. */
type SummaryUpdate = { summary?: string };

/**
 * Builds the optional summary column update.
 * @param summary The aggregate summary.
 * @returns An update fragment.
 */
function summaryUpdate(summary: JobSummary | undefined): SummaryUpdate {
  return summary === undefined ? {} : { summary: JSON.stringify(summary) };
}

/** Optional update columns for a job's readable error. */
type ErrorUpdate = { error?: string | null };

/**
 * Builds the optional error column update.
 * @param error The error text.
 * @returns An update fragment.
 */
function errorUpdate(error: string | null | undefined): ErrorUpdate {
  return error === undefined ? {} : { error: error?.slice(0, 1000) ?? null };
}

/** Optional update columns for a linked import run. */
type ImportRunUpdate = { import_run_id?: string | null };

/**
 * Builds the optional import_run column update.
 * @param importRunId The import run ID.
 * @returns An update fragment.
 */
function importRunUpdate(
  importRunId: string | null | undefined,
): ImportRunUpdate {
  return importRunId === undefined ? {} : { import_run_id: importRunId };
}

/**
 * Completes a running run without touching a run that already finished.
 * @param db The database.
 * @param id The run.
 * @param outcome Its terminal outcome.
 * @returns Whether this call changed the row.
 */
export async function completeJobRun(
  db: Db,
  id: string,
  outcome: CompleteJobRun,
): Promise<boolean> {
  const result = await db
    .updateTable("job_run")
    .set({
      status: outcome.status,
      finished_at: outcome.at,
      ...summaryUpdate(outcome.summary),
      ...errorUpdate(outcome.error),
      ...importRunUpdate(outcome.importRunId),
    })
    .where("id", "=", id)
    .where("status", "=", "running")
    .executeTakeFirst();
  return Number(result.numUpdatedRows) > 0;
}

/**
 * Fails a queued or running run. A terminal run is left unchanged.
 * @param db The database.
 * @param id The run.
 * @param outcome The readable error and any partial summary.
 * @returns Whether this call changed the row.
 */
export async function failJobRun(
  db: Db,
  id: string,
  outcome: FailJobRun,
): Promise<boolean> {
  const result = await db
    .updateTable("job_run")
    .set({
      status: "failed",
      finished_at: outcome.at,
      error: outcome.error.slice(0, 1000),
      ...summaryUpdate(outcome.summary),
      ...importRunUpdate(outcome.importRunId),
    })
    .where("id", "=", id)
    .where("status", "in", ACTIVE_JOB_STATUSES)
    .executeTakeFirst();
  return Number(result.numUpdatedRows) > 0;
}
