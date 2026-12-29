import { type MeetingDetail, getMeeting, getMeetingTranscripts } from "@pma/db";

import { artifactLabel } from "../../../../app/utils/labels";

/**
 * A meeting's public record, including every transcript in artifact order.
 * @param event The request with the stable meeting ID.
 * @returns Markdown with absolute citations.
 */
export default defineEventHandler(async (event) => {
  const db = useDb(event);
  const id = getRouterParam(event, "id") ?? "";
  const meeting = await getMeeting(db, id);
  if (!meeting)
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  const origin = siteOrigin(event);
  const url = origin + meetingPath(meeting);
  const lines = [
    `# ${markdownText(meeting.displayTitle)}`,
    url,
    id,
    markdownWhen(meeting),
  ];
  for (const body of meeting.bodies)
    lines.push(markdownLink(body.name, origin + bodyPath(body)));
  if (meeting.url) lines.push(markdownLink("Publisher", meeting.url));
  if (meeting.location) lines.push(markdownText(meeting.location));
  if (meeting.notice) lines.push(markdownText(meeting.notice));
  if (meeting.rescheduledTo)
    lines.push(
      markdownLink(
        "Replacement meeting",
        origin + meetingPath(meeting.rescheduledTo),
      ),
    );
  lines.push(...meetingRecords(meeting, url));
  for (const transcript of await getMeetingTranscripts(db, id))
    lines.push(...markdownTranscript(url, transcript));
  setResponseHeader(event, "content-type", "text/markdown; charset=utf-8");
  return lines.join("\n\n") + "\n";
});

/**
 * A meeting's agenda in publication order and current record links.
 * @param meeting Public meeting detail.
 * @param url Absolute meeting address.
 * @returns Markdown blocks.
 */
function meetingRecords(meeting: MeetingDetail, url: string): string[] {
  const lines: string[] = [];
  if (meeting.agendaItems.length > 0) {
    lines.push("## Agenda");
    for (const item of meeting.agendaItems) {
      const title = [item.number, item.title].filter(Boolean).join(" ");
      lines.push(
        `- ${markdownLink(title, url + "#" + item.id)}${item.description ? " — " + markdownText(item.description) : ""}`,
      );
    }
  }
  if (meeting.artifacts.length > 0) {
    lines.push("## Records");
    for (const artifact of meeting.artifacts) {
      const version = artifact.provenance;
      const title = [
        artifactLabel(artifact.type, version.stage),
        artifact.title,
      ]
        .filter(Boolean)
        .join(" — ");
      lines.push(
        `- ${markdownLink(title, version.sourceUrl)} — ${markdownSource(version)}`,
      );
    }
  }
  return lines;
}
