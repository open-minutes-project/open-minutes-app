import { getHeldJob, saveMachineTranscript } from "@pma/db";
import { z } from "zod";

const modelName = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[\w.@/:-]+$/u);

const result = z.object({
  /** Such as `mlx-community/cohere-transcribe-2.0-8bit`. */
  model: modelName,
  /**
   * The model that numbered the speakers, such as
   * `pyannote/speaker-diarization-community-1`; absent without labels.
   */
  diarizer: modelName.optional(),
  segments: z
    .array(
      z.object({
        /** Milliseconds from the start of the recording. */
        start: z.int().min(0),
        text: z.string().max(5000),
        /** Who is talking, 1, 2, … in order of first speech. */
        speaker: z.int().min(1).max(1000).optional(),
      }),
    )
    .max(100_000),
});

/**
 * Saves the transcript a worker made, for every meeting with the recording,
 * and marks the job done.
 * @param event The current request, with the worker's bearer token.
 * @returns How many meetings got it; 409 if the worker no longer holds the
 *   job, 422 for a malformed body.
 */
export default defineEventHandler(
  async (event): Promise<{ meetings: number }> => {
    const worker = await requireWorker(event);
    const parsed = result.safeParse(await readBody(event));
    if (!parsed.success) {
      throw createError({
        statusCode: 422,
        statusMessage: "The transcript has problems",
        data: { issues: parsed.error.issues.map((i) => i.message) },
      });
    }
    const db = useDb(event);
    const id = getRouterParam(event, "id") ?? "";
    const job = await getHeldJob(db, id, worker.id);
    if (!job) {
      throw createError({
        statusCode: 409,
        statusMessage: "This worker no longer holds the job",
      });
    }
    const meetings = await saveMachineTranscript(
      { db },
      {
        youtubeId: id,
        ...(job.audioSource === "archive"
          ? {
              audioSource: job.audioSource,
              archiveItem: job.archiveItem,
              audioFile: job.audioFile,
            }
          : { audioSource: job.audioSource }),
        engine: "worker",
        model: parsed.data.model,
        diarizer: parsed.data.diarizer ?? null,
        segments: parsed.data.segments,
      },
    );
    return { meetings };
  },
);
