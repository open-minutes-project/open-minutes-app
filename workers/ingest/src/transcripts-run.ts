/**
 * The transcript work queued after each round of imports: the NCSD
 * recordings backfill (#55), the Internet Archive caption lookup (#36), then
 * Whisper jobs within the budget (#37).
 */
import type { Db } from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import type { BlobStore } from "./blobs.ts";
import { runCaptions, type CaptionSummary } from "./captions.ts";
import {
  runDistrictViewBackfill,
  type BackfillSummary,
} from "./districtview.ts";
import type { DocumentStore } from "./documents.ts";
import {
  startTranscriptions,
  type ScheduleDeps,
  type ScheduleSummary,
} from "./whisper-schedule.ts";

/** What the transcript work runs against. */
export interface TranscriptWorkDeps {
  db: Db;
  raw: BlobStore;
  documents: DocumentStore;
  fetch: PluginFetch;
  limits: ScheduleDeps["limits"];
  start: ScheduleDeps["start"];
}

/** What each part did; a failed backfill is reported, not thrown. */
export type TranscriptsSummary = CaptionSummary &
  ScheduleSummary & { backfill: BackfillSummary | string };

/**
 * Runs the backfill, the caption lookup and Whisper scheduling, in that
 * order, so matched backfill videos don't wait for an Archive lookup.
 * @param deps What it runs against.
 * @returns What each part did.
 */
export async function runTranscriptWork(
  deps: TranscriptWorkDeps,
): Promise<TranscriptsSummary> {
  const backfill = await runDistrictViewBackfill(deps).catch(
    (error: unknown) => `failed: ${String(error)}`,
  );
  const captions = await runCaptions(deps);
  const whisper = await startTranscriptions(deps);
  return { ...captions, ...whisper, backfill };
}
