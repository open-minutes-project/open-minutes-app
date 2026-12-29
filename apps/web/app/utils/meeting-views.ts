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
 * The views with something in them. The transcript opens first when there is
 * one, or else the agenda's items do, or the records.
 * @param has What the meeting has.
 * @param has.transcripts How many transcripts.
 * @param has.items How many agenda items.
 * @param has.agenda Whether its agenda has items, or a document to read.
 * @param has.records How many records, such as minutes and videos.
 * @returns The views in order, and the first to open, if there are any.
 */
export function meetingViews(has: {
  transcripts: number;
  items: number;
  agenda: boolean;
  records: number;
}): { views: MeetingViewLink[]; first: MeetingView | null } {
  const views: MeetingViewLink[] = [];
  if (has.transcripts > 0) {
    views.push({ name: "transcript", label: "Transcript" });
  }
  if (has.agenda) {
    views.push({ name: "agenda", label: "Agenda", count: has.items });
  }
  if (has.records > 0) {
    views.push({ name: "records", label: "Records", count: has.records });
  }
  // An agenda whose items haven't been read is only a link, also in records.
  const unread = has.transcripts === 0 && has.items === 0 && has.records > 0;
  const first = unread ? "records" : (views[0]?.name ?? null);
  return { views, first };
}

/**
 * Says what a meeting's page has, for link previews.
 * @param views The page's views.
 * @returns Such as "Agenda and records of the ", or "" when it has none.
 */
export function contentsOf(views: readonly MeetingViewLink[]): string {
  const names = views.map((v, i) =>
    i === 0 ? v.label : v.label.toLowerCase(),
  );
  const last = names.pop();
  if (!last) return "";
  const list = names.length > 0 ? `${names.join(", ")} and ${last}` : last;
  return `${list} of the `;
}
