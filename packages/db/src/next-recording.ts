/**
 * Which of a meeting's recordings a targeted transcription works on, and the
 * transcript that decides whether it may.
 */
import type {
  ExistingMeetingTranscript,
  MeetingTranscriptionRecording,
  MeetingTranscriptionTarget,
} from "./meeting-transcription-target.ts";

/** A transcript with the recording it's of, when that's known. */
export type LoadedTranscript = ExistingMeetingTranscript & {
  youtubeId: string | null;
};

/**
 * How authoritative a transcript is.
 * @param transcript The transcript.
 * @returns Its rank; lower is better.
 */
function rank(transcript: ExistingMeetingTranscript): number {
  if (transcript.origin === "official") return 0;
  if (transcript.origin === "machine" && transcript.model !== null) return 1;
  if (transcript.origin === "platform_captions") return 2;
  return 3;
}

/**
 * Picks the most authoritative transcript when a meeting has several.
 * @param transcripts The meeting's transcript artifacts.
 * @returns The official, caption, or first machine transcript, if any.
 */
function bestTranscript(
  transcripts: readonly ExistingMeetingTranscript[],
): ExistingMeetingTranscript | null {
  return transcripts.toSorted((a, b) => rank(a) - rank(b))[0] ?? null;
}

/**
 * Picks the recording to transcribe next, with the transcript that decides
 * whether it may be. A meeting can have several recordings, such as one for
 * each part, so ones speech-to-text has done are passed over while another is
 * left. An official transcript covers them all.
 * @param recordings The meeting's recordings, in order.
 * @param transcripts The meeting's transcripts.
 * @returns The recording, and its transcript if any.
 */
export function nextRecording(
  recordings: MeetingTranscriptionRecording[],
  transcripts: LoadedTranscript[],
): Pick<MeetingTranscriptionTarget, "recording" | "existingTranscript"> {
  const isDone = (recording: MeetingTranscriptionRecording) =>
    transcripts.some(
      (t) =>
        t.origin === "machine" &&
        t.model !== null &&
        t.youtubeId === recording.youtubeId,
    );
  const next = recordings.find((recording) => !isDone(recording));
  const others = new Set(
    recordings.filter((r) => r !== next).map((r) => r.youtubeId),
  );
  const relevant = next
    ? transcripts.filter(
        (t) =>
          t.origin === "official" ||
          t.youtubeId === null ||
          !others.has(t.youtubeId),
      )
    : transcripts;
  const best = bestTranscript(relevant);
  return {
    recording: next ?? recordings[0] ?? null,
    existingTranscript: best && {
      id: best.id,
      origin: best.origin,
      model: best.model,
      title: best.title,
    },
  };
}
