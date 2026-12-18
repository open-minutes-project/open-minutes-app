/**
 * Writes a job run's stored summary as a short readable result, for the
 * admin Overview and Activity pages.
 */
import { transcriptModelLabel } from "./labels";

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
 * Writes counts as "3 checked, 1 failed", leaving out zero counts listed
 * as optional.
 * @param summary The stored summary.
 * @param fields Each field and its word, and whether a zero is left out.
 * @returns A short readable result.
 */
function counts(
  summary: Record<string, unknown>,
  fields: readonly (readonly [string, string, boolean?])[],
): string {
  return fields
    .filter(([key, , optional]) => !optional || count(summary[key]) > 0)
    .map(([key, word]) => `${count(summary[key])} ${word}`)
    .join(", ");
}

/** How each kind's summary is written. */
const FORMATTERS: Record<string, (summary: Record<string, unknown>) => string> =
  {
    import: formatImportSummary,
    link_check: (s) =>
      counts(s, [
        ["checked", "checked"],
        ["broken", "broken"],
        ["archived", "archived"],
        ["saveRequests", "save requests"],
      ]),
    transcript_scan: formatTranscriptScanSummary,
    transcription: formatTranscriptionSummary,
    backfill: (s) =>
      counts(s, [
        ["chunksDone", "chunks done"],
        ["meetingsCreated", "new"],
        ["meetingsUpdated", "updated"],
        ["meetingsFailed", "failed", true],
      ]),
    recording_match: (s) =>
      counts(s, [
        ["channels", "channels"],
        ["linked", "linked"],
        ["failed", "failed", true],
      ]),
    districtview_match: (s) =>
      counts(s, [
        ["matched", "matched"],
        ["unmatched", "unmatched"],
        ["transcripts", "transcripts"],
      ]),
    caption_lookup: (s) =>
      counts(s, [
        ["checked", "checked"],
        ["imported", "imported"],
        ["failed", "failed", true],
      ]),
    wayback: (s) =>
      counts(s, [
        ["archived", "archived"],
        ["saveRequests", "save requests"],
      ]),
    notices: (s) => counts(s, [["sent", "notices sent"]]),
    alerts: () => "Source alert checked",
  };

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
  return FORMATTERS[kind]?.(summary) || "No summary yet";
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
  if (typeof summary.youtubeId === "string") {
    return `Recording ${summary.youtubeId}`;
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
