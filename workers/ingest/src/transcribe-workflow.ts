/**
 * The Whisper Workflow (#37): fetch → transcribe → index. One step per chunk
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

import type { Env } from "./index.ts";
import {
  finishTranscription,
  planChunks,
  transcribeChunk,
  WHISPER_MODEL,
  type SpeechToText,
  type TranscribeParams,
} from "./whisper.ts";

/** One per isolate, so per-host rate limits hold across steps. */
const politeFetch = createPoliteFetch();

const chunkStep = {
  retries: { limit: 4, delay: "1 minute", backoff: "exponential" },
  timeout: "5 minutes",
} as const;

/**
 * Whisper through the Workers AI binding.
 * @param ai The binding.
 * @returns A function from base64 audio to Whisper's output.
 */
function whisper(ai: Ai): SpeechToText {
  return async (audio, initialPrompt) =>
    await ai.run(WHISPER_MODEL, {
      audio,
      language: "en",
      ...(initialPrompt ? { initial_prompt: initialPrompt } : {}),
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
    const deps = { fetch: politeFetch, transcribe: whisper(this.env.AI) };
    try {
      const parts: TranscriptSegment[][] = [];
      for (const chunk of planChunks(params.bytes, params.seconds)) {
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
          await finishTranscription(
            { db, documents: this.env.DOCUMENTS },
            params,
            parts,
          ),
      );
    } catch (error) {
      await step.do("record failure", async () => {
        await finishTranscriptionJob(db, params.youtubeId, {
          error: error instanceof Error ? error.message : String(error),
          at: new Date(),
        });
      });
      throw error;
    }
  }
}
