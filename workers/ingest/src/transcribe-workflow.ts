/**
 * The transcription Workflow: fetch → transcribe → index, with Workers AI
 * Whisper or Cohere's API (`engines.ts`). One step per chunk
 * of audio, so a long meeting survives a failed request, and the parts done
 * aren't paid for twice.
 */
import {
  appendJobRunLog,
  createDb,
  finishTranscriptionJob,
  heartbeatJobRun,
  type Db,
  type TranscriptSegment,
} from "@pma/db";
import { createPoliteFetch } from "@pma/source-sdk";
import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";

import {
  cohereTranscriber,
  whisperTranscriber,
  type Transcriber,
} from "./engines.ts";
import type { Env } from "./index.ts";
import {
  finishTranscription,
  planChunks,
  transcribeChunk,
  type TranscribeParams,
} from "./whisper.ts";

/** One per isolate, so per-host rate limits hold across steps. */
const politeFetch = createPoliteFetch();

const chunkStep = {
  retries: { limit: 4, delay: "1 minute", backoff: "exponential" },
  timeout: "5 minutes",
} as const;

/**
 * The engine a job asked for.
 * @param env The bindings.
 * @param engine The job's engine.
 * @returns The engine.
 */
function transcriberFor(
  env: Env,
  engine: TranscribeParams["engine"],
): Transcriber {
  if (engine === "cohere-api") {
    if (!env.COHERE_API_KEY) throw new Error("COHERE_API_KEY isn't set");
    return cohereTranscriber(env.COHERE_API_KEY);
  }
  return whisperTranscriber(
    async (model, input) =>
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the binding's types are per model
      await env.AI.run(
        model as "@cf/openai/whisper-large-v3-turbo",
        input as never,
      ),
  );
}

/**
 * Records on the job run that a chunk is done, so it isn't shown as stuck
 * during a long recording. A failed report never fails the chunk.
 * @param db The database.
 * @param jobRunId The run, if the job has one.
 * @param done Chunks done.
 * @param total Chunks in all.
 * @returns Nothing.
 */
async function reportChunk(
  db: Db,
  jobRunId: string | undefined,
  done: number,
  total: number,
): Promise<void> {
  if (!jobRunId) return;
  const at = new Date().toISOString();
  try {
    await heartbeatJobRun(db, jobRunId, at);
    await appendJobRunLog(db, jobRunId, [
      { at, level: "info", message: `Transcribed part ${done} of ${total}` },
    ]);
  } catch (error) {
    console.error("Reporting transcription progress failed", error);
  }
}

/**
 * Records a failed job on its recording and run.
 * @param db The database.
 * @param params The job.
 * @param error What went wrong.
 * @returns Nothing.
 */
async function recordFailure(
  db: Db,
  params: TranscribeParams,
  error: unknown,
): Promise<void> {
  await finishTranscriptionJob(db, params.youtubeId, {
    error: error instanceof Error ? error.message : String(error),
    at: new Date(),
    jobRunId: params.jobRunId,
  });
}

/** Transcribes one recording's Archive audio. */
export class TranscribeWorkflow extends WorkflowEntrypoint<
  Env,
  TranscribeParams
> {
  /**
   * Runs the job.
   * @param event The recording to transcribe.
   * @param step Durable steps.
   * @returns Nothing.
   */
  override async run(
    event: Readonly<WorkflowEvent<TranscribeParams>>,
    step: WorkflowStep,
  ): Promise<void> {
    const params = event.payload;
    const db = createDb(this.env.DB);
    const transcriber = transcriberFor(this.env, params.engine);
    const deps = { fetch: politeFetch, transcriber };
    try {
      const parts: TranscriptSegment[][] = [];
      const chunks = planChunks(
        params.bytes,
        params.seconds,
        transcriber.chunkBytes,
      );
      for (const chunk of chunks) {
        const previous = parts.at(-1)?.at(-1)?.text;
        // oxlint-disable-next-line no-await-in-loop -- chunks run in order; each prompts the next
        const part = await step.do(
          `chunk ${chunk.index}`,
          chunkStep,
          async () => {
            const segments = await transcribeChunk(
              deps,
              params,
              chunk,
              previous,
            );
            await reportChunk(
              db,
              params.jobRunId,
              parts.length + 1,
              chunks.length,
            );
            return segments;
          },
        );
        parts.push(part);
      }
      await step.do(
        "save",
        async () =>
          await finishTranscription({ db }, params, parts, transcriber.model),
      );
    } catch (error) {
      await step.do("record failure", () => recordFailure(db, params, error));
      throw error;
    }
  }
}
