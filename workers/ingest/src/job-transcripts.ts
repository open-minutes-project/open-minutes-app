/** Builds and runs the transcript-work pass for one durable job. */
import { createDb } from "@pma/db";

import { politeFetch } from "./polite.ts";
import {
  runTranscriptWork,
  type TranscriptsSummary,
} from "./transcripts-run.ts";
import type { TranscribeParams } from "./whisper.ts";

/** The bindings needed to run transcript work. */
export interface TranscriptsJobEnv {
  DB: D1Database;
  RAW: R2Bucket;
  TRANSCRIBE: Workflow<TranscribeParams>;
  TRANSCRIBE_DAY_MINUTES: string;
  TRANSCRIBE_MONTH_MINUTES: string;
  /** Cohere API key (a secret), for the `cohere-api` engine; optional. */
  COHERE_API_KEY?: string;
}

/**
 * Runs the NCSD backfill and the caption lookup, then starts Whisper jobs
 * for recordings without any.
 * @param env The bindings.
 * @param jobRunId The transcript scan's run, if any.
 * @returns What the pass did.
 */
export async function runTranscriptsJob(
  env: TranscriptsJobEnv,
  jobRunId?: string,
): Promise<TranscriptsSummary> {
  return await runTranscriptWork({
    db: createDb(env.DB),
    ...(jobRunId ? { jobRunId } : {}),
    raw: env.RAW,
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
