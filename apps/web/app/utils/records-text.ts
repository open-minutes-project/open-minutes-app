import type { TranscriptStatus } from "../components/TranscriptStatusTag.vue";
import { artifactTypeLabels } from "./labels.ts";
import { transcriptStatusDisplay } from "./status-looks.ts";

const transcribed = new Set<TranscriptStatus>([
  "official",
  "captions",
  "machine",
]);

/**
 * What a meeting has to read or play, in a few words for a list.
 * @param meeting The meeting.
 * @param meeting.transcript Whether it has a transcript, or why not.
 * @param meeting.artifactTypes The types of its records.
 * @returns Such as `["Computer transcript, agenda, video"]`, with a
 *   transcript that's on its way said apart. Empty when nothing was found.
 */
export function recordsText(meeting: {
  transcript: TranscriptStatus;
  artifactTypes: readonly string[];
}): string[] {
  const status = transcriptStatusDisplay(meeting.transcript, "list")?.label;
  const ready = transcribed.has(meeting.transcript);
  const names = [
    ...(status && ready ? [status] : []),
    ...meeting.artifactTypes
      .filter((t) => t !== "attachment" && t !== "transcript")
      .map((t) => artifactTypeLabels[t] ?? t),
  ];
  const found = names
    .map((name, i) => (i === 0 ? name : name.toLowerCase()))
    .join(", ");
  return [found, ready ? "" : (status ?? "")].filter(Boolean);
}
