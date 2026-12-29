import type { TranscriptStatus } from "../components/TranscriptStatusTag.vue";

const missingText: Partial<Record<TranscriptStatus, string>> = {
  upcoming: "The transcript will appear here after the meeting.",
  not_held:
    "This meeting wasn't held as scheduled, so there's no transcript of it.",
  transcribing:
    "The recording is being transcribed now. The transcript will appear here when it's done, usually within a day.",
  waiting:
    "This meeting's recording is waiting to be transcribed. The transcript will appear here when it's done.",
  unavailable:
    "A recording of this meeting was found, but its audio can't be fetched to transcribe yet. We'll keep trying.",
  no_recording:
    "No recording of this meeting has been found, so there's no transcript yet.",
};

/**
 * Why a meeting has no transcript, in one or two sentences.
 * @param status Where its transcript stands.
 * @returns Such as "The transcript will appear here after the meeting."
 */
export function missingTranscriptText(status: TranscriptStatus): string {
  return missingText[status] ?? missingText.waiting!;
}
