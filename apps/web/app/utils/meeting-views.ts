/**
 * Which views a meeting's page has, and which one opens first.
 */

/** A view of a meeting. Each has its own part of the page. */
export type MeetingView = "transcript" | "agenda" | "records";

/** A view's link. */
export interface MeetingViewLink {
  name: MeetingView;
  label: string;
  count?: number;
}

/**
 * The views with something in them. The transcript is always one, since it
 * says why there's none yet. It opens first when there is one, or else the
 * agenda's items do, or the records.
 * @param has What the meeting has.
 * @param has.transcripts How many transcripts.
 * @param has.items How many agenda items.
 * @param has.agenda Whether its agenda has items, or a document to read.
 * @param has.records How many records, such as minutes and videos.
 * @returns The views in order, and the first to open.
 */
export function meetingViews(has: {
  transcripts: number;
  items: number;
  agenda: boolean;
  records: number;
}): { views: MeetingViewLink[]; first: MeetingView } {
  const views: MeetingViewLink[] = [
    { name: "transcript", label: "Transcript" },
  ];
  if (has.agenda) {
    views.push({ name: "agenda", label: "Agenda", count: has.items });
  }
  if (has.records > 0) {
    views.push({ name: "records", label: "Records", count: has.records });
  }
  let first: MeetingView = "transcript";
  if (has.transcripts === 0) {
    if (has.items > 0) first = "agenda";
    else if (has.records > 0) first = "records";
  }
  return { views, first };
}
