/**
 * Records each scheduled transcription as its own run under the transcript
 * scan that started it (issue #144).
 */
import { jobDedupKeyForRecording, startJobStep, type Db } from "@pma/db";

/** What recording a transcription run needs. */
export interface TranscriptionStepDeps {
  db: Db;
  /** The transcript scan, if any. */
  jobRunId?: string;
}

/**
 * Records one recording's transcription as a run under the scan, so Activity
 * shows it on its own. Without a scan, or when it can't be recorded, the
 * job still goes ahead.
 * @param deps What it runs against.
 * @param youtubeId The recording.
 * @param now The current time.
 * @param waiting Whether it waits for a worker to claim it.
 * @returns The run, or null.
 */
export async function transcriptionStep(
  deps: TranscriptionStepDeps,
  youtubeId: string,
  now: Date,
  waiting = false,
): Promise<string | null> {
  if (!deps.jobRunId) return null;
  const step = {
    kind: "transcription" as const,
    parentId: deps.jobRunId,
    dedupKey: jobDedupKeyForRecording(youtubeId),
    summary: { youtubeId },
    waiting,
  };
  return await startJobStep(deps.db, step, now.toISOString()).catch(
    (error: unknown) => {
      console.error("Recording a transcription run failed", youtubeId, error);
      return null;
    },
  );
}
