/**
 * The transcription Workflow: fetch → transcribe → index, with Workers AI
 * Whisper or Cohere's API (`engines.ts`). One step per chunk
 * of audio, so a long meeting survives a failed request, and the parts done
 * aren't paid for twice.
 */
import {
  createDb,
  finishTranscriptionJob,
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
      for (const chunk of planChunks(
        params.bytes,
        params.seconds,
        transcriber.chunkBytes,
      )) {
        const previous = parts.at(-1)?.at(-1)?.text;
        // oxlint-disable-next-line no-await-in-loop -- chunks run in order; each prompts the next
        const part = await step.do(
          `chunk ${chunk.index}`,
          chunkStep,
          async () => await transcribeChunk(deps, params, chunk, previous),
        );
        parts.push(part);
      }
      await step.do(
        "save",
        async () =>
          await finishTranscription({ db }, params, parts, transcriber.model),
      );
    } catch (error) {
      await step.do("record failure", async () => {
        await finishTranscriptionJob(db, params.youtubeId, {
          error: error instanceof Error ? error.message : String(error),
          at: new Date(),
          jobRunId: params.jobRunId,
        });
      });
      throw error;
    }
  }
}
