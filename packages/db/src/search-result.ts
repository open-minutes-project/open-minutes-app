/**
 * Search results: their shape, and turning selected rows into them.
 */
import { sql } from "kysely";

import { meetingDisplayTitle } from "./meeting-title.ts";
import type { ArtifactType, MeetingStatus, SearchEntryKind } from "./schema.ts";
import {
  open,
  toSegments,
  trimSegments,
  type TextSegment,
} from "./search-text.ts";
import type { TranscriptStatus } from "./transcript-status.ts";

/** A match within a meeting. */
export interface SearchResult {
  kind: Exclude<SearchEntryKind, "meeting">;
  /** The matched record's TypeID. */
  id: string;
  /** The title, split into matched and unmatched runs. */
  title: TextSegment[];
  /**
   * An excerpt around the matches, from an agenda item's description or a
   * transcript's text.
   */
  excerpt: TextSegment[] | null;
  /** The agenda's own label, such as "VI.C.2", for agenda items. */
  agendaNumber: string | null;
  /** The document's type, for documents. */
  artifactType: ArtifactType | null;
  /** The agenda item a document belongs to, if any. */
  agendaItemId: string | null;
  /**
   * An agenda item's attachments with the same title. They aren't results of
   * their own, unless only documents of their type were asked for.
   */
  attachments: number;
}

/** The meeting that a group of results belongs to. */
export interface SearchMeeting {
  id: string;
  title: string;
  /** The title to show; see `meetingDisplayTitle`. */
  displayTitle: string;
  /** The title to show, split into matched and unmatched runs. */
  heading: TextSegment[];
  startAt: string;
  timeZone: string;
  /** The convening body's name. */
  bodyName: string | null;
  /** The name of the convening body's place. */
  placeName: string | null;
  /** Whether it has a transcript, or why not. */
  transcript: TranscriptStatus;
}

export interface SearchGroup {
  meeting: SearchMeeting;
  /** All its matches: those in `results`, its title's, and any left out. */
  matches: number;
  /** Its best matches, or a page of them when searching one meeting. */
  results: SearchResult[];
}

/**
 * A name from a meeting's convening body.
 * @param column The body's own name, or its place's.
 * @returns A subquery on the outer query's `m`.
 */
export function convening(column: "b.name" | "j.name") {
  return sql<string | null>`(
    SELECT ${sql.ref(column)} FROM meeting_body AS mb
    INNER JOIN body AS b ON b.id = mb.body_id
    INNER JOIN jurisdiction AS j ON j.id = b.jurisdiction_id
    WHERE mb.meeting_id = m.id
    ORDER BY mb.position LIMIT 1
  )`;
}

/**
 * Shapes a row's meeting.
 * @param row A selected match. If it's the meeting's own title, the heading
 *   shows what matched.
 * @returns The meeting.
 */
export function toMeeting(row: {
  kind: SearchEntryKind;
  title: string;
  meetingId: string;
  meetingTitle: string;
  status: MeetingStatus;
  startAt: string;
  timeZone: string;
  location: string | null;
  sameTitle: string;
  bodyName: string | null;
  placeName: string | null;
  transcript: TranscriptStatus;
}): SearchMeeting {
  const { meetingTitle, startAt, timeZone } = row;
  const named = { ...row, title: meetingTitle };
  const displayTitle = meetingDisplayTitle(named, row.bodyName);
  // Only the stored title can match, not the label after it.
  const unlabeled = meetingDisplayTitle(
    { ...named, sameTitle: "[]" },
    row.bodyName,
  );
  const label = displayTitle.slice(unlabeled.length);
  return {
    id: row.meetingId,
    title: meetingTitle,
    displayTitle,
    heading:
      row.kind === "meeting"
        ? [
            ...trimSegments(toSegments(row.title), unlabeled),
            ...(label ? [{ text: label, match: false }] : []),
          ]
        : [{ text: displayTitle, match: false }],
    startAt,
    timeZone,
    bodyName: row.bodyName,
    placeName: row.placeName,
    transcript: row.transcript,
  };
}

/**
 * Shapes one match within a meeting.
 * @param row The selected row.
 * @param row.id The matched record's TypeID.
 * @param row.title Its marked title.
 * @param row.excerpt Marked text around the matches in its body.
 * @param row.agendaNumber An agenda item's label.
 * @param row.artifactType A document's type.
 * @param row.agendaItemId A document's agenda item.
 * @param row.attachments An agenda item's attachments with the same title.
 * @param kind What matched.
 * @returns The result.
 */
export function toResult(
  row: {
    id: string;
    title: string;
    excerpt: string | null;
    agendaNumber: string | null;
    artifactType: ArtifactType | null;
    agendaItemId: string | null;
    attachments: number;
  },
  kind: SearchResult["kind"],
): SearchResult {
  const { excerpt } = row;
  return {
    kind,
    id: row.id,
    title: toSegments(row.title),
    excerpt:
      (kind === "agenda_item" || row.artifactType === "transcript") &&
      excerpt?.includes(open)
        ? toSegments(excerpt)
        : null,
    agendaNumber: row.agendaNumber,
    artifactType: row.artifactType,
    agendaItemId: row.agendaItemId,
    attachments: Number(row.attachments),
  };
}
