/** Reads Archive audio metadata for a targeted transcription. */
import type { CaptionCheckTable } from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { failed, type FailedOutcome } from "./targeted-outcome.ts";
import { readAudioInfo } from "./whisper.ts";

/** Checked Archive audio and its length, ready for an engine. */
export interface TargetAudio {
  audioSource: "archive";
  archiveItem: string;
  audioFile: string;
  bytes: number;
  seconds: number;
}

/**
 * Describes an error for the job's readable error column.
 * @param error Anything thrown.
 * @returns Its message.
 */
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Explains why a fresh Archive lookup left no audio to transcribe.
 * @param check The caption/Archive lookup.
 * @returns The reason, or null when audio is available.
 */
function unavailableAudioReason(check: CaptionCheckTable): string | null {
  if (check.outcome === "not_archived" || !check.archive_item) {
    return "No Internet Archive copy of this recording was found, so its captions and audio couldn't be checked.";
  }
  if (!check.audio_file) {
    return "The Internet Archive has this recording, but no usable audio file was found for transcription.";
  }
  return null;
}

/**
 * Reads usable audio metadata from a caption check that found no captions.
 * @param fetch The polite fetch.
 * @param check The fresh Archive lookup.
 * @returns The audio details, or a readable failure.
 */
export async function readTargetAudio(
  fetch: PluginFetch,
  check: CaptionCheckTable,
): Promise<
  { ok: true; audio: TargetAudio } | { ok: false; failure: FailedOutcome }
> {
  const unavailable = unavailableAudioReason(check);
  if (unavailable || !check.archive_item || !check.audio_file) {
    return {
      ok: false,
      failure: failed(unavailable ?? "No usable audio was found.", "audio", {
        outcome: "unavailable",
      }),
    };
  }
  try {
    const info = await readAudioInfo(
      fetch,
      check.archive_item,
      check.audio_file,
    );
    if (!info) {
      return {
        ok: false,
        failure: failed(
          "The Archive's metadata has no size or length for the audio.",
          "audio",
        ),
      };
    }
    return {
      ok: true,
      audio: {
        audioSource: "archive",
        archiveItem: check.archive_item,
        audioFile: check.audio_file,
        ...info,
      },
    };
  } catch (error) {
    return {
      ok: false,
      failure: failed(
        "Couldn't read the recording's audio details: " + message(error),
        "audio",
      ),
    };
  }
}
