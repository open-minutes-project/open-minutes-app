import type { MeetingSummary, MeetingTranscript } from "@pma/db";

import { inputDateTime } from "../../app/utils/dates";
import { formatOffset, transcriptOriginLabels } from "../../app/utils/labels";
import { passageHref } from "../../app/utils/transcript-anchors";

/**
 * Keep imported text on one line and escape markup and embedded links.
 * @param value The publisher's text.
 * @returns Plain words for a Markdown heading, label or paragraph.
 */
export function markdownText(value: string): string {
  return value
    .replaceAll(/\s+/gu, " ")
    .trim()
    .replaceAll(/[\\`*_[\]<>~&|]/gu, "\\$&");
}

/**
 * Only link to web resources. Encode delimiters in publisher URLs.
 * @param label Plain link text.
 * @param url An absolute address, if known.
 * @returns A Markdown link or just its label.
 */
export function markdownLink(label: string, url?: string | null): string {
  const text = markdownText(label);
  if (!url || !URL.canParse(url)) return text;
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return text;
  return `[${text}](${parsed.href.replaceAll("(", "%28").replaceAll(")", "%29")})`;
}

/**
 * A portable local date with the meeting's own zone.
 * @param meeting The meeting to describe.
 * @returns Its local date, time, zone and status.
 */
export function markdownWhen(
  meeting: Pick<MeetingSummary, "startAt" | "timeZone" | "status">,
): string {
  const { date, time } = inputDateTime(meeting.startAt, meeting.timeZone);
  return `${date} ${time} ${meeting.timeZone} (${meeting.status})`;
}

/**
 * Preserve each recording's passage anchors, even for simultaneous timestamps.
 * @param url The absolute canonical meeting URL.
 * @param t One public transcript.
 * @returns Its Markdown paragraphs in reading order.
 */
export function markdownTranscript(
  url: string,
  t: MeetingTranscript,
): string[] {
  const origin = transcriptOriginLabels[t.origin] ?? "Transcript";
  const lines = [`## ${markdownLink(origin, t.sourceUrl)}`, t.artifactId];
  if (t.model) lines.push(`Model: ${markdownText(t.model)}`);
  if (t.origin !== "official")
    lines.push(
      "Check quotations against the recording. Automatic transcription can contain errors.",
    );
  const labels = new Map(t.speakers.map((s) => [s.speaker, s]));
  for (const passage of t.passages) {
    const at = markdownLink(
      formatOffset(passage.start),
      passageHref(url, t.artifactId, passage.start),
    );
    const text =
      passage.turns
        ?.map((turn) => {
          if (turn.speaker === null) return markdownText(turn.text);
          const label = labels.get(turn.speaker);
          const who = label
            ? ` (${markdownText(label.name)}, ${label.status})`
            : "";
          return `Speaker ${turn.speaker}${who}: ${markdownText(turn.text)}`;
        })
        .join("  \n") ?? markdownText(passage.text);
    lines.push(`${at} ${text}`);
  }
  return lines;
}
