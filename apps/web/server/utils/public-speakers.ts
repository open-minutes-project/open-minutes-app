import type { SpeakerLabel, SpeakerTurn } from "@pma/db";

/**
 * Only publish the current transcript version's resolved labels. Never use a
 * commenter's display alias as a name, or extract names from the spoken text.
 * @param speakers Labels from getMeetingTranscripts for one transcript.
 * @returns Public identities and their evidence, keyed by local speaker number.
 */
export function publicSpeakerLabels(speakers: readonly SpeakerLabel[]) {
  return new Map(
    speakers.map(
      ({ speaker, status, name, role }) =>
        [
          speaker,
          {
            speaker,
            status,
            name: status === "commenter" ? null : name,
            role: status === "commenter" ? null : role,
          },
        ] as const,
    ),
  );
}

/**
 * Keep evidence with the quotation when a single turn is copied or exported.
 * @param turns One passage's turns, absent on older recordings.
 * @param labels Public labels for the same transcript version.
 * @returns Numbered turns with evidence or a null attribution.
 */
export function publicTurns(
  turns: readonly SpeakerTurn[] | undefined,
  labels: ReturnType<typeof publicSpeakerLabels>,
) {
  return turns?.map(({ speaker, start, text }) => ({
    speaker,
    start,
    text,
    attribution: speaker === null ? null : (labels.get(speaker) ?? null),
  }));
}
