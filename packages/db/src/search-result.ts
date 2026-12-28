/**
 * One search result: its shape, and turning a selected row into it.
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

export interface SearchResult {
  kind: SearchEntryKind;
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
  meeting: {
    id: string;
    title: string;
    /** The title to show; see `meetingDisplayTitle`. */
    displayTitle: string;
    startAt: string;
    timeZone: string;
    /** The convening body's name. */
    bodyName: string | null;
    /** The name of the convening body's place. */
    placeName: string | null;
    /** Whether it has a transcript, or why not. */
    transcript: TranscriptStatus;
  };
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
 * Shapes one result row.
 * @param row The selected row.
 * @returns The result.
 */
export function toResult(row: {
  kind: SearchEntryKind;
  id: string;
  title: string;
  excerpt: string | null;
  agendaNumber: string | null;
  artifactType: ArtifactType | null;
  agendaItemId: string | null;
  meetingId: string;
  meetingTitle: string;
  status: MeetingStatus;
  startAt: string;
  timeZone: string;
  bodyName: string | null;
  placeName: string | null;
  transcript: TranscriptStatus;
}): SearchResult {
  const { excerpt } = row;
  const { meetingTitle, status, startAt, timeZone } = row;
  const displayTitle = meetingDisplayTitle(
    { title: meetingTitle, status, startAt, timeZone },
    row.bodyName,
  );
  const title = toSegments(row.title);
  return {
    kind: row.kind,
    id: row.id,
    title: row.kind === "meeting" ? trimSegments(title, displayTitle) : title,
    excerpt:
      (row.kind === "agenda_item" || row.artifactType === "transcript") &&
      excerpt?.includes(open)
        ? toSegments(excerpt)
        : null,
    agendaNumber: row.agendaNumber,
    artifactType: row.artifactType,
    agendaItemId: row.agendaItemId,
    meeting: {
      id: row.meetingId,
      title: meetingTitle,
      displayTitle,
      startAt,
      timeZone,
      bodyName: row.bodyName,
      placeName: row.placeName,
      transcript: row.transcript,
    },
  };
}
