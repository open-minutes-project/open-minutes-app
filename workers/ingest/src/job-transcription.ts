/** Runs one targeted transcription queue message with durable job claims. */
import { completeJobRun, createDb, failJobRun, type Db } from "@pma/db";

import { executeClaimedJob } from "./job-execution.ts";
import { politeFetch } from "./polite.ts";
import {
  runTargetedTranscription,
  type TargetedTranscriptionDeps,
  type TargetedTranscriptionOutcome,
} from "./targeted-transcription.ts";
import type { TranscribeParams } from "./whisper.ts";

/** The bindings needed to process one targeted transcription. */
export interface TargetedTranscriptionEnv {
  DB: D1Database;
  TRANSCRIBE: Workflow<TranscribeParams>;
  TRANSCRIBE_DAY_MINUTES: string;
  TRANSCRIBE_MONTH_MINUTES: string;
  /** Cohere API key (a secret), for the `cohere-api` engine; optional. */
  COHERE_API_KEY?: string;
}

/**
 * Claims, runs and records one targeted transcription with explicit deps.
 * @param db The database.
 * @param meetingId The meeting the admin asked to transcribe.
 * @param jobRunId The durable job run carrying the request.
 * @param deps The fetch, budget, engine and Workflow starter.
 * @returns The outcome, or null when the run was already terminal.
 */
export async function executeTargetedTranscription(
  db: Db,
  meetingId: string,
  jobRunId: string,
  deps: TargetedTranscriptionDeps,
): Promise<TargetedTranscriptionOutcome | null> {
  return await executeClaimedJob(
    db,
    jobRunId,
    () => deps.now?.() ?? new Date(),
    async () => await runTargetedTranscription(deps, meetingId, jobRunId),
    async (outcome, at) => {
      if (outcome.status === "succeeded") {
        await completeJobRun(db, jobRunId, {
          status: "succeeded",
          summary: outcome.summary,
          error: null,
          at,
        });
      } else if (outcome.status === "failed") {
        await failJobRun(db, jobRunId, {
          error: outcome.error ?? "The targeted transcription failed",
          summary: outcome.summary,
          at,
        });
      }
    },
  );
}

/**
 * Claims and processes one targeted transcription request.
 * @param env The Worker bindings.
 * @param meetingId The meeting the admin asked to transcribe.
 * @param jobRunId The durable job run carrying the request.
 * @returns The outcome, or null when the run was already terminal.
 */
export async function runTargetedTranscriptionJob(
  env: TargetedTranscriptionEnv,
  meetingId: string,
  jobRunId: string,
): Promise<TargetedTranscriptionOutcome | null> {
  const db = createDb(env.DB);
  return await executeTargetedTranscription(db, meetingId, jobRunId, {
    db,
    fetch: politeFetch,
    limits: {
      dayMinutes: Number(env.TRANSCRIBE_DAY_MINUTES),
      monthMinutes: Number(env.TRANSCRIBE_MONTH_MINUTES),
    },
    cohereReady: Boolean(env.COHERE_API_KEY),
    start: async (params) => {
      const instance = await env.TRANSCRIBE.create({
        id: params.youtubeId + "-" + Date.now(),
        params,
      });
      return instance.id;
    },
  });
}
