/**
 * The recordings and transcript work queued after each round of imports:
 * each body's recording channel, the NCSD recordings backfill, the
 * Internet Archive caption lookup, then Whisper jobs within the budget.
 */
import { trackJobStep, type Db, type JobStepOutcome } from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import type { BlobStore } from "./blobs.ts";
import { runCaptions, type CaptionSummary } from "./captions.ts";
import {
  runDistrictViewBackfill,
  type BackfillSummary,
} from "./districtview.ts";
import { runRecordingChannels, type RecordingsSummary } from "./recordings.ts";
import {
  startTranscriptions,
  type ScheduleDeps,
  type ScheduleSummary,
} from "./whisper-schedule.ts";

/** What the transcript work runs against. */
export interface TranscriptWorkDeps {
  db: Db;
  raw: BlobStore;
  fetch: PluginFetch;
  limits: ScheduleDeps["limits"];
  start: ScheduleDeps["start"];
  cohereReady?: boolean;
  /** The transcript scan run; each part becomes a run under it. */
  jobRunId?: string;
  now?: () => Date;
}

/**
 * Describes a part's counts as a run outcome: partial when some failed.
 * @param summary What the part did.
 * @param failed How many of its items failed.
 * @returns The outcome.
 */
function counted(summary: object, failed: number): JobStepOutcome {
  return {
    status: failed > 0 ? "partial" : "succeeded",
    summary: { ...summary },
    error: failed > 0 ? `${failed} failed` : null,
  };
}

/** What each part did; a failed channel step or backfill is reported. */
export type TranscriptsSummary = CaptionSummary &
  ScheduleSummary & {
    recordings: RecordingsSummary | string;
    backfill: BackfillSummary | string;
  };

/**
 * Runs the recording channels, the backfill, the caption lookup and Whisper
 * scheduling, in that order, so newly linked videos don't wait for an
 * Archive lookup.
 * @param deps What it runs against.
 * @returns What each part did.
 */
export async function runTranscriptWork(
  deps: TranscriptWorkDeps,
): Promise<TranscriptsSummary> {
  const now = deps.now ?? ((): Date => new Date());
  const step = (
    kind: "recording_match" | "districtview_match" | "caption_lookup",
  ) => (deps.jobRunId ? { kind, parentId: deps.jobRunId } : null);
  const recordings = await trackJobStep(
    deps.db,
    step("recording_match"),
    now,
    async () => await runRecordingChannels(deps),
    (done) => counted(done, done.failed),
  ).catch((error: unknown) => `failed: ${String(error)}`);
  const backfill = await trackJobStep(
    deps.db,
    step("districtview_match"),
    now,
    async () => await runDistrictViewBackfill(deps),
    (done) => counted(done, 0),
  ).catch((error: unknown) => `failed: ${String(error)}`);
  const captions = await trackJobStep(
    deps.db,
    step("caption_lookup"),
    now,
    async () => await runCaptions(deps),
    (done) => counted(done, done.failed),
  );
  const whisper = await startTranscriptions(deps);
  return { ...captions, ...whisper, recordings, backfill };
}
