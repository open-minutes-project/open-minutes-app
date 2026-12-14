import type { TranscriptionLimits } from "@pma/db";

/** The ingest Worker's Whisper limits, mirrored on the web app. */
const DEFAULT_DAY_MINUTES = 150;
const DEFAULT_MONTH_MINUTES = 4500;

/**
 * Reads the Whisper budget variables, falling back to the deployed defaults.
 * @param env The web app's Cloudflare bindings and variables.
 * @returns The daily and monthly audio-minute limits.
 */
export function transcriptionLimits(env: {
  TRANSCRIBE_DAY_MINUTES?: string;
  TRANSCRIBE_MONTH_MINUTES?: string;
}): TranscriptionLimits {
  const day = Number(env.TRANSCRIBE_DAY_MINUTES);
  const month = Number(env.TRANSCRIBE_MONTH_MINUTES);
  return {
    dayMinutes: Number.isFinite(day) ? day : DEFAULT_DAY_MINUTES,
    monthMinutes: Number.isFinite(month) ? month : DEFAULT_MONTH_MINUTES,
  };
}
