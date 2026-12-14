/** Result shapes shared by targeted transcription's stages. */
import type { JobSummary } from "@pma/db";

/** How a targeted request ended, or that another system will finish it. */
export interface TargetedTranscriptionOutcome {
  status: "succeeded" | "failed" | "running";
  summary: JobSummary;
  error?: string;
}

/** A failed outcome with a readable reason and summary stage. */
export interface FailedOutcome extends TargetedTranscriptionOutcome {
  status: "failed";
  error: string;
}

/**
 * Builds a terminal failed outcome.
 * @param error The readable reason.
 * @param stage Which part of the targeted process failed.
 * @param extra Additional summary fields.
 * @returns The failed outcome.
 */
export function failed(
  error: string,
  stage: string,
  extra: JobSummary = {},
): FailedOutcome {
  return {
    status: "failed",
    error,
    summary: { outcome: "failed", stage, ...extra },
  };
}
