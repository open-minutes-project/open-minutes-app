/** Checks and audit events for creating a job run (issue #114). */
import type { CompiledQuery } from "kysely";

import { buildAuditEvent } from "./audit.ts";
import type { Db } from "./index.ts";
import {
  jobQueueDeadline,
  jobQuietDeadline,
  type NewJobRun,
} from "./job-run-types.ts";

/**
 * Rejects creation inputs that would break the model.
 * @param input The proposed run.
 * @returns Nothing.
 */
export function validateNewJobRun(input: NewJobRun): void {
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
export function buildCreationAudit(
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
export function buildRetryAudit(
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
 * When a new run counts as stuck: a quiet limit after it starts, or the
 * queue limit after it may first run.
 * @param input The run.
 * @param startedAt When it started, or null while it waits.
 * @returns The deadline, ISO 8601.
 */
export function startDeadline(
  input: NewJobRun,
  startedAt: string | null,
): string {
  return startedAt
    ? jobQuietDeadline(input.kind, startedAt)
    : jobQueueDeadline(input.queuedAt, input.delaySeconds);
}
