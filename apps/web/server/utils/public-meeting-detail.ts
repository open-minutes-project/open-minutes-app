import type { MeetingDetail, MeetingTranscript } from "@pma/db";

import { passageHref } from "../../app/utils/transcript-anchors";

/**
 * Explicit public fields shared by the meeting API and bulk files.
 * @param m The meeting detail.
 * @param origin Canonical site origin.
 * @returns Citable records and stable join keys.
 */
export function publicMeetingDetail(m: MeetingDetail, origin: string) {
  const url = origin + meetingPath(m);
  return {
    id: m.id,
    title: m.displayTitle,
    url,
    sourceUrl: m.url,
    startAt: m.startAt,
    startTimeUnknown: m.startTimeUnknown,
    endAt: m.endAt,
    timeZone: m.timeZone,
    status: m.status,
    location: m.location,
    bodies: m.bodies.map((b) => ({
      id: b.id,
      name: b.name,
      url: origin + bodyPath(b),
      jurisdiction: {
        id: b.jurisdiction.id,
        name: b.jurisdiction.name,
        url: origin + jurisdictionPath(b.jurisdiction),
      },
    })),
    agendaItems: m.agendaItems.map((a) => ({
      id: a.id,
      number: a.number,
      parentId: a.parentId,
      bodyId: a.body?.id ?? null,
      title: a.title,
      description: a.description,
      url: url + "#" + a.id,
    })),
    records: m.artifacts.map((a) => ({
      id: a.id,
      title: a.title,
      type: a.type,
      agendaItemId: a.agendaItemId,
      bodyId: a.bodyId,
      provenance: a.provenance,
    })),
  };
}

/**
 * Use the same public speaker evidence for the API and downloads.
 * @param t A transcript and its current labels.
 * @param url Canonical meeting URL.
 * @param passages Optional subset to publish.
 * @returns Citable transcript passages and attribution.
 */
export function publicTranscriptDetail(
  t: MeetingTranscript,
  url: string,
  passages = t.passages,
) {
  const labels = publicSpeakerLabels(t.speakers);
  return {
    artifactId: t.artifactId,
    provenance: t.provenance,
    speakers: [...labels.values()],
    passages: passages.map((p) => ({
      start: p.start,
      text: p.text,
      turns: publicTurns(p.turns, labels),
      url: passageHref(url, t.artifactId, p.start),
      recordingUrl: recordingHref(t.youtubeId, p.start),
    })),
  };
}
