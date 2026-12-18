/** Formatting helpers for the admin Overview and Activity pages. */
import { transcriptModelLabel } from "./labels";

/** A durable background job's status, as shown on the admin pages. */
export type JobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "partial"
  | "failed"
  | "cancelled";

/** A job kind stored on `job_run`. */
export type JobKind =
  | "import"
  | "transcript_scan"
  | "link_check"
  | "transcription";

/** One row from the Activity API. */
export interface AdminJobRow {
  id: string;
  kind: JobKind;
  status: JobStatus;
  trigger: "schedule" | "manual";
  targetId: string | null;
  targetName: string | null;
  targetPath: string | null;
  requestedBy: { id: string; name: string; email: string } | null;
  summary: Record<string, unknown>;
  error: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

const KIND_LABELS: Record<JobKind, string> = {
  import: "Import",
  transcription: "Transcription",
  transcript_scan: "Transcript search",
  link_check: "Link check",
};

/**
 * Names a kind of job for people.
 * @param kind The stored job kind.
 * @returns Such as "Transcript search".
 */
export function adminJobKindLabel(kind: JobKind): string {
  return KIND_LABELS[kind];
}

/**
 * Names what a run worked on, for a row or a heading.
 * @param run The run's kind, target and target name.
 * @returns The source or meeting, or what a scan covers.
 */
export function adminJobTargetLabel(run: {
  kind: JobKind;
  targetId: string | null;
  targetName: string | null;
}): string {
  if (run.targetName) return run.targetName;
  if (run.targetId) return run.targetId;
  if (run.kind === "transcript_scan") return "All recordings";
  if (run.kind === "link_check") return "All links";
  return "No target";
}

/**
 * Reads a numeric summary field without trusting its stored type.
 * @param value The stored value.
 * @returns The number, or zero when it isn't finite.
 */
function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/**
 * Reads a nested summary object.
 * @param value The stored value.
 * @returns The object, or null if it isn't one.
 */
function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Names an optional model, such as a Whisper or Cohere model.
 * @param value The stored model ID.
 * @returns The human-readable model name, or null.
 */
function modelName(value: unknown): string | null {
  return typeof value === "string" && value
    ? transcriptModelLabel(value)
    : null;
}

/**
 * Writes one job run's aggregate outcome for the console table.
 * @param kind The job kind.
 * @param summary The stored JSON summary.
 * @returns A short readable result.
 */
export function formatAdminJobSummary(
  kind: string,
  summary: Record<string, unknown>,
): string {
  if (Object.keys(summary).length === 0) return "No summary yet";
  if (kind === "import") {
    return formatImportSummary(summary);
  }
  if (kind === "link_check") {
    return formatLinkCheckSummary(summary);
  }
  if (kind === "transcript_scan") {
    return formatTranscriptScanSummary(summary);
  }
  if (kind === "transcription") {
    return formatTranscriptionSummary(summary);
  }
  return "No summary yet";
}

/**
 * Writes import counts.
 * @param summary The stored import summary.
 * @returns A short readable result.
 */
function formatImportSummary(summary: Record<string, unknown>): string {
  const parts = [
    `${count(summary.meetingsListed)} listed`,
    `${count(summary.meetingsCreated)} new`,
    `${count(summary.meetingsUpdated)} updated`,
  ];
  if (count(summary.meetingsFailed) > 0) {
    parts.push(`${count(summary.meetingsFailed)} failed`);
  }
  if (count(summary.meetingsDeferred) > 0) {
    parts.push(`${count(summary.meetingsDeferred)} deferred`);
  }
  if (count(summary.versionsAdded) > 0) {
    parts.push(`${count(summary.versionsAdded)} new versions`);
  }
  return parts.join(", ");
}

/**
 * Writes link-check counts.
 * @param summary The stored link-check summary.
 * @returns A short readable result.
 */
function formatLinkCheckSummary(summary: Record<string, unknown>): string {
  return [
    `${count(summary.checked)} checked`,
    `${count(summary.broken)} broken`,
    `${count(summary.archived)} archived`,
    `${count(summary.saveRequests)} save requests`,
  ].join(", ");
}

/**
 * Writes transcript-scan counts.
 * @param summary The stored scan summary.
 * @returns A short readable result.
 */
function formatTranscriptScanSummary(summary: Record<string, unknown>): string {
  const captions = record(summary.captions);
  const whisper = record(summary.whisper);
  const recordings = record(summary.recordings);
  const backfill = record(summary.backfill);
  const parts: string[] = [];
  if (captions) {
    const failed = count(captions.failed);
    parts.push(
      `Captions: ${count(captions.checked)} checked, ${count(captions.imported)} imported${failed > 0 ? `, ${failed} failed` : ""}`,
    );
  }
  if (whisper && Array.isArray(whisper.started)) {
    parts.push(`Whisper: ${whisper.started.length} started`);
  }
  if (recordings) {
    parts.push(`Recording channels: ${count(recordings.linked)} linked`);
  }
  if (backfill) {
    parts.push(`Backfill: ${count(backfill.transcripts)} transcripts`);
  }
  return parts.join("; ");
}

/**
 * Writes a targeted transcription's outcome.
 * @param summary The stored transcription summary.
 * @returns A short readable result.
 */
function formatTranscriptionSummary(summary: Record<string, unknown>): string {
  const outcome = typeof summary.outcome === "string" ? summary.outcome : "";
  if (outcome === "captions") return "Captions imported";
  if (outcome === "already_transcribed") return "Transcript already existed";
  if (outcome === "queued_for_worker") {
    return "Queued for a transcription worker";
  }
  if (outcome === "budget_stopped")
    return "Stopped by the transcription budget";
  if (outcome === "transcription") {
    const model = modelName(summary.model);
    const meetings = count(summary.meetings);
    const written = `${meetings} ${meetings === 1 ? "meeting" : "meetings"} saved`;
    return model ? `${written} with ${model}` : written;
  }
  if (outcome === "started") {
    return typeof summary.engine === "string"
      ? `Started with ${summary.engine}`
      : "Transcription started";
  }
  if (outcome === "failed" || outcome === "unavailable") {
    return "No transcript added";
  }
  return "No summary yet";
}

/**
 * Extracts a readable budget-stop reason from a job summary.
 * @param summary The stored JSON summary.
 * @returns The budget reason, or null when the job wasn't budget-stopped.
 */
export function adminJobBudgetPause(
  summary: Record<string, unknown>,
): string | null {
  if (typeof summary.paused === "string") return summary.paused;
  const whisper = record(summary.whisper);
  return whisper && typeof whisper.paused === "string" ? whisper.paused : null;
}

/**
 * Writes who or what triggered a run.
 * @param run The run's trigger and optional requester.
 * @returns "Scheduled" or the requesting admin's name and email.
 */
export function adminJobTriggerLabel(run: {
  trigger: "schedule" | "manual";
  requestedBy: { name: string; email: string } | null;
}): string {
  if (run.trigger === "schedule") return "Scheduled";
  if (!run.requestedBy) return "Manual";
  const name = run.requestedBy.name || run.requestedBy.email;
  return run.requestedBy.email && run.requestedBy.email !== name
    ? `${name} (${run.requestedBy.email})`
    : name;
}

/**
 * Formats an audio duration in minutes for the Whisper budget context.
 * @param seconds Seconds of audio.
 * @returns Such as "12.5 minutes".
 */
export function formatAudioMinutes(seconds: number): string {
  const minutes = Math.round((seconds / 60) * 10) / 10;
  return `${minutes.toFixed(minutes % 1 === 0 ? 0 : 1)} minutes`;
}
