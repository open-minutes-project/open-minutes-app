/**
 * The transcript work queued after each round of imports: the Internet
 * Archive caption lookup (#36), then Whisper jobs within the budget (#37).
 */
import type { Db } from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { runCaptions, type CaptionSummary } from "./captions.ts";
import type { DocumentStore } from "./documents.ts";
import {
  startTranscriptions,
  type ScheduleDeps,
  type ScheduleSummary,
} from "./whisper-schedule.ts";

/** What the transcript work runs against. */
export interface TranscriptWorkDeps {
  db: Db;
  documents: DocumentStore;
  fetch: PluginFetch;
  limits: ScheduleDeps["limits"];
  start: ScheduleDeps["start"];
}

/** What each part did. */
export type TranscriptsSummary = CaptionSummary & ScheduleSummary;

/**
 * Runs the caption lookup, then Whisper scheduling, so recordings with
 * captions never take Whisper minutes.
 * @param deps What it runs against.
 * @returns What each part did.
 */
export async function runTranscriptWork(
  deps: TranscriptWorkDeps,
): Promise<TranscriptsSummary> {
  const captions = await runCaptions(deps);
  const whisper = await startTranscriptions(deps);
  return { ...captions, ...whisper };
}
