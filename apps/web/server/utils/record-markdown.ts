import type {
  MeetingSummary,
  MeetingTranscript,
  RecordProvenance,
} from "@pma/db";

import { inputDateTime } from "../../app/utils/dates";
import { formatOffset, recordOriginLabel } from "../../app/utils/labels";
import { passageHref } from "../../app/utils/transcript-anchors";
import { publicSpeakerLabels } from "./public-speakers";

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
  meeting: Pick<
    MeetingSummary,
    "startAt" | "startTimeUnknown" | "timeZone" | "status"
  >,
): string {
  const { date, time } = inputDateTime(meeting.startAt, meeting.timeZone);
  const at = meeting.startTimeUnknown ? "(start time unknown)" : time;
  return `${date} ${at} ${meeting.timeZone} (${meeting.status})`;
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
  const origin = recordOriginLabel(t.origin);
  const lines = [
    `## ${markdownLink(origin, t.sourceUrl)}`,
    t.artifactId,
    markdownSource(t.provenance),
  ];
  if (t.origin !== "official")
    lines.push(
      "Check quotations against the recording. Automatic transcription can contain errors.",
    );
  const labels = publicSpeakerLabels(t.speakers);
  if (labels.size > 0)
    lines.push(
      "Speaker numbers apply to this recording only. Confirmed names were checked by a person. Matched and likely names are estimates. Public commenters remain unnamed.",
    );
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
          const who =
            label?.status === "commenter"
              ? " (public commenter)"
              : label?.name
                ? ` (${markdownText(label.name)}, ${label.status})`
                : "";
          return `Speaker ${turn.speaker}${who}: ${markdownText(turn.text)}`;
        })
        .join("  \n") ?? markdownText(passage.text);
    lines.push(`${at} ${text}`);
  }
  return lines;
}

/**
 * Describe the version used for a record independently of its link status.
 * @param source Public provenance.
 * @returns One line of citable metadata.
 */
export function markdownSource(source: RecordProvenance): string {
  const fields = [
    recordOriginLabel(source.origin),
    `version ${source.versionId ?? "unknown"}`,
    `retrieved ${source.retrievedAt ?? "unknown"}`,
    `link checked ${source.linkCheckedAt ?? "unknown"}`,
  ];
  if (!source.sourceUrl) fields.push("source URL unknown");
  if (source.contentCheckedAt)
    fields.push(`file checked ${source.contentCheckedAt}`);
  if (source.origin === "machine")
    fields.push(`model ${markdownText(source.model ?? "unknown")}`);
  if (source.type === "minutes")
    fields.push(`approval status ${source.stage ?? "unknown"}`);
  return fields.join(", ");
}
