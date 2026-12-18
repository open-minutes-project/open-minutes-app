/** Formatting helpers for the admin Overview and Activity pages. */

/** A durable background job's status, as shown on the admin pages. */
export type JobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "partial"
  | "failed"
  | "cancelled"
  | "paused";

/** A job kind stored on `job_run`. */
export type JobKind =
  | "import"
  | "transcript_scan"
  | "link_check"
  | "transcription"
  | "backfill"
  | "recording_match"
  | "districtview_match"
  | "caption_lookup"
  | "wayback"
  | "alerts"
  | "notices";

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
  /** The run this one is part of, if any. */
  parentId: string | null;
  /** When it last reported progress. */
  heartbeatAt: string | null;
  /** When its next report is due; null while it waits on purpose. */
  deadlineAt: string | null;
  /** When an admin asked it to stop, if one did. */
  cancelRequestedAt: string | null;
  /** Whether it has missed its deadline while still queued or running. */
  stuck: boolean;
}

const KIND_LABELS: Record<JobKind, string> = {
  import: "Import",
  transcription: "Transcription",
  transcript_scan: "Transcript search",
  link_check: "Link check",
  backfill: "Backfill",
  recording_match: "Recording match",
  districtview_match: "DistrictView match",
  caption_lookup: "Caption lookup",
  wayback: "Internet Archive lookup",
  alerts: "Source alert",
  notices: "Subscriber notices",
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
  if (run.kind === "transcript_scan" || run.kind === "caption_lookup") {
    return "All recordings";
  }
  if (run.kind === "recording_match") return "Recording channels";
  if (run.kind === "districtview_match") return "DistrictView recordings";
  if (run.kind === "link_check" || run.kind === "wayback") return "All links";
  if (run.kind === "notices") return "Subscribers";
  return "No target";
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
