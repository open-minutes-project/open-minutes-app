import { getMeeting, getMeetingTranscripts } from "@pma/db";

import { passageHref } from "../../../../../app/utils/transcript-anchors";

export default defineEventHandler(async (event) => {
  const { page = "1", artifactId } = publicQuery(event, ["page", "artifactId"]);
  const db = useDb(event);
  const m = publicRecord(
    await getMeeting(db, getRouterParam(event, "id") ?? ""),
  );
  const transcripts = await getMeetingTranscripts(db, m.id);
  const t = publicRecord(
    artifactId
      ? transcripts.find((row) => row.artifactId === artifactId)
      : transcripts[0],
  );
  const url = siteOrigin(event) + meetingPath(m);
  const pageSize = 100;
  const passages = t.passages.slice(
    (Number(page) - 1) * pageSize,
    Number(page) * pageSize,
  );
  return {
    meetingId: m.id,
    url,
    artifactId: t.artifactId,
    provenance: t.provenance,
    speakers: t.speakers,
    total: t.passages.length,
    page: Number(page),
    pageSize,
    passages: passages.map((p) => ({
      start: p.start,
      text: p.text,
      turns: p.turns,
      url: passageHref(url, t.artifactId, p.start),
      recordingUrl: recordingHref(t.youtubeId, p.start),
    })),
  };
});
