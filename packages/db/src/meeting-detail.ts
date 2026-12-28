/**
 * The full view of one meeting for its page: bodies, closed
 * session citations, agenda items and artifacts with their versions.
 */
import type { BodyRef } from "./body-detail.ts";
import type { Db } from "./index.ts";
import { loadArtifacts } from "./meeting-artifacts.ts";
import { meetingDisplayTitle, meetingNotice } from "./meeting-title.ts";
import type {
  ArtifactType,
  LinkStatus,
  MeetingStatus,
  MinutesStage,
  TranscriptOrigin,
} from "./schema.ts";
import {
  transcriptStatus,
  type TranscriptStatus,
} from "./transcript-status.ts";
import { parseTypeId } from "./typeid.ts";

export interface MeetingBody extends BodyRef {
  jurisdiction: BodyRef;
}

export interface AgendaItem {
  id: string;
  parentId: string | null;
  number: string | null;
  title: string;
  description: string | null;
  /** The body acting on it in a joint session. */
  body: BodyRef | null;
  matter: { id: string; title: string } | null;
  /**
   * Where the item's discussion starts in one transcript, when a source
   * published it or a person verified it. Never estimated.
   */
  transcriptStart: { artifactId: string; offset: number } | null;
}

export interface ArtifactVersion {
  id: string;
  artifactId: string;
  sourceUrl: string;
  retrievedAt: string;
  mediaType: string | null;
  byteSize: number | null;
  contentHash: string | null;
  stage: MinutesStage | null;
  /** The last link-health check of `sourceUrl`, if any. */
  link: VersionLink | null;
}

/** What link-health checks found about a version's URL. */
export interface VersionLink {
  status: LinkStatus;
  checkedAt: string | null;
  /** Where a moved link ends up. */
  finalUrl: string | null;
  /** An Internet Archive replacement for a broken link. */
  archiveUrl: string | null;
}

export interface Artifact {
  id: string;
  agendaItemId: string | null;
  bodyId: string | null;
  type: ArtifactType;
  title: string | null;
  sequence: number;
  origin: TranscriptOrigin | null;
  /** Newest first; the first is the current one. */
  versions: ArtifactVersion[];
}

export interface MeetingDetail {
  id: string;
  title: string;
  /** The title to show; see `meetingDisplayTitle`. */
  displayTitle: string;
  /** The publisher's words, when they announce a cancellation. */
  notice: string | null;
  status: MeetingStatus;
  startAt: string;
  endAt: string | null;
  timeZone: string;
  location: string | null;
  closed: boolean;
  url: string | null;
  rescheduledTo: {
    id: string;
    title: string;
    startAt: string;
    timeZone: string;
  } | null;
  /** The convening body first. */
  bodies: MeetingBody[];
  closedAuthorities: {
    citedText: string;
    citation: string | null;
    label: string | null;
    sourceUrl: string | null;
  }[];
  /** In agenda order; nest them by `parentId`. */
  agendaItems: AgendaItem[];
  artifacts: Artifact[];
  /** Whether it has a transcript, or why not. */
  transcript: TranscriptStatus;
}

/**
 * Loads a meeting's own row and its replacement, if rescheduled.
 * @param db The database.
 * @param id A meeting TypeID.
 * @returns The row, or `undefined` if there's no such meeting.
 */
async function loadMeetingRow(db: Db, id: string) {
  return await db
    .selectFrom("meeting as m")
    .leftJoin("meeting as r", "r.id", "m.rescheduled_to_id")
    .select([
      "m.id",
      "m.title",
      "m.status",
      "m.start_at as startAt",
      "m.end_at as endAt",
      "m.time_zone as timeZone",
      "m.location",
      "m.closed",
      "m.url",
      "r.id as rId",
      "r.title as rTitle",
      "r.start_at as rStartAt",
      "r.time_zone as rTimeZone",
      transcriptStatus(new Date().toISOString()).as("transcript"),
    ])
    .where("m.id", "=", id)
    .executeTakeFirst();
}

/**
 * Loads the bodies a meeting convened, convening body first.
 * @param db The database.
 * @param id A meeting TypeID.
 * @returns The bodies with their jurisdictions.
 */
async function loadBodies(db: Db, id: string): Promise<MeetingBody[]> {
  const rows = await db
    .selectFrom("meeting_body as mb")
    .innerJoin("body as b", "b.id", "mb.body_id")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select(["b.id", "b.name", "j.id as jId", "j.name as jName"])
    .where("mb.meeting_id", "=", id)
    .orderBy("mb.position")
    .orderBy("b.name")
    .execute();
  return rows.map(({ jId, jName, ...body }) =>
    Object.assign(body, { jurisdiction: { id: jId, name: jName } }),
  );
}

/**
 * Loads a meeting's agenda in order.
 * @param db The database.
 * @param id A meeting TypeID.
 * @returns Every agenda item, sections included.
 */
async function loadAgendaItems(db: Db, id: string): Promise<AgendaItem[]> {
  const rows = await db
    .selectFrom("agenda_item as i")
    .leftJoin("body as b", "b.id", "i.body_id")
    .leftJoin("matter as t", "t.id", "i.matter_id")
    .select([
      "i.id",
      "i.parent_id as parentId",
      "i.number",
      "i.title",
      "i.description",
      "b.id as bodyId",
      "b.name as bodyName",
      "t.id as matterId",
      "t.title as matterTitle",
      "i.transcript_artifact_id as startArtifactId",
      "i.transcript_start_ms as startMs",
    ])
    .where("i.meeting_id", "=", id)
    .orderBy("i.position")
    .execute();
  return rows.map(
    ({
      bodyId,
      bodyName,
      matterId,
      matterTitle,
      startArtifactId,
      startMs,
      ...item
    }) =>
      Object.assign(item, {
        body: bodyId && bodyName ? { id: bodyId, name: bodyName } : null,
        matter:
          matterId && matterTitle ? { id: matterId, title: matterTitle } : null,
        transcriptStart:
          startArtifactId && startMs !== null
            ? { artifactId: startArtifactId, offset: startMs }
            : null,
      }),
  );
}

/**
 * One meeting with its bodies, closed-session citations, agenda and
 * artifacts.
 * @param db The database.
 * @param id A meeting TypeID, such as from a URL.
 * @returns The meeting, or `undefined` if the ID is malformed or unknown.
 */
export async function getMeeting(
  db: Db,
  id: string,
): Promise<MeetingDetail | undefined> {
  if (!parseTypeId(id, "meeting")) return undefined;
  const row = await loadMeetingRow(db, id);
  if (!row) return undefined;
  const { rId, rTitle, rStartAt, rTimeZone, closed, ...meeting } = row;
  const [bodies, closedAuthorities, agendaItems, artifacts] = await Promise.all(
    [
      loadBodies(db, id),
      db
        .selectFrom("meeting_closed_authority as c")
        .leftJoin("legal_authority as a", "a.id", "c.legal_authority_id")
        .select([
          "c.cited_text as citedText",
          "a.citation",
          "a.label",
          "a.source_url as sourceUrl",
        ])
        .where("c.meeting_id", "=", id)
        .orderBy("c.id")
        .execute(),
      loadAgendaItems(db, id),
      loadArtifacts(db, id),
    ],
  );
  return Object.assign(meeting, {
    displayTitle: meetingDisplayTitle(meeting, bodies[0]?.name ?? null),
    notice: meetingNotice(meeting),
    closed: closed === 1,
    rescheduledTo:
      rId && rTitle && rStartAt && rTimeZone
        ? { id: rId, title: rTitle, startAt: rStartAt, timeZone: rTimeZone }
        : null,
    bodies,
    closedAuthorities,
    agendaItems,
    artifacts,
  });
}
