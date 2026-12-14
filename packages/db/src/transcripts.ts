/**
 * Transcripts: the parsed lines of transcript artifacts, the
 * Internet Archive caption lookups that create them, and the passages shown
 * on a meeting's transcript page.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type {
  CaptionCheckOutcome,
  CaptionCheckTable,
  TranscriptOrigin,
} from "./schema.ts";

/** One caption line. */
export interface TranscriptSegment {
  /** Milliseconds from the start of the recording. */
  start: number;
  text: string;
}

/**
 * Stores a transcript artifact's lines, replacing any parsed from an earlier
 * version. Triggers put the text in the search index.
 * @param db The database.
 * @param transcript What to store.
 * @param transcript.artifactId The transcript artifact.
 * @param transcript.versionId The version the lines came from.
 * @param transcript.segments The lines, in order.
 * @param transcript.model The model that made them; omit for a caption file.
 * @returns Nothing.
 */
export async function saveTranscript(
  db: Db,
  transcript: {
    artifactId: string;
    versionId: string;
    segments: TranscriptSegment[];
    model?: string | null;
  },
): Promise<void> {
  const model = transcript.model ?? null;
  const segments = JSON.stringify(
    transcript.segments.map((s) => [s.start, s.text]),
  );
  await db
    .insertInto("transcript")
    .values({
      artifact_id: transcript.artifactId,
      artifact_version_id: transcript.versionId,
      segments,
      model,
    })
    .onConflict((oc) =>
      oc.column("artifact_id").doUpdateSet({
        artifact_version_id: transcript.versionId,
        segments,
        model,
        updated_at: sql`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      }),
    )
    .execute();
}

/** A recording that may have captions on the Internet Archive. */
export interface CaptionCandidate {
  /** The video artifact. */
  artifactId: string;
  meetingId: string;
  youtubeId: string;
  sequence: number;
  /** The last lookup, if any. */
  lastOutcome: CaptionCheckOutcome | null;
}

/** Days between lookups while a recording is new; the Archive can lag a week. */
const RECENT_RECHECK_DAYS = 2;
/** Days a recording counts as new. */
const RECENT_DAYS = 30;
/** Days between lookups once it isn't. */
const OLD_RECHECK_DAYS = 30;

/**
 * Lists video artifacts with a YouTube ID whose meeting has no transcript of
 * that video yet, and that are due a lookup: never checked, checked and found
 * (another meeting shares the video), or not found and due a recheck. Newest
 * meetings first.
 * @param db The database.
 * @param options When it is, and how many to return.
 * @param options.now The current time.
 * @param options.limit The most to return.
 * @returns The recordings to look up.
 */
export async function listCaptionCandidates(
  db: Db,
  options: { now: Date; limit: number },
): Promise<CaptionCandidate[]> {
  const at = (days: number) =>
    new Date(options.now.getTime() - days * 86_400_000).toISOString();
  const youtubeId = sql<string>`json_extract(a.extras, '$.youtubeId')`;
  return await db
    .selectFrom("artifact as a")
    .innerJoin("meeting as m", "m.id", "a.meeting_id")
    .leftJoin("caption_check as c", (join) =>
      join.on("c.youtube_id", "=", youtubeId),
    )
    .select([
      "a.id as artifactId",
      "a.meeting_id as meetingId",
      youtubeId.as("youtubeId"),
      "a.sequence",
      "c.outcome as lastOutcome",
    ])
    .where("a.type", "=", "video")
    .where(youtubeId, "is not", null)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("artifact as t")
            .select("t.id")
            .whereRef("t.meeting_id", "=", "a.meeting_id")
            .where("t.type", "=", "transcript")
            .where(sql`json_extract(t.extras, '$.youtubeId')`, "=", youtubeId),
        ),
      ),
    )
    .where((eb) =>
      eb.or([
        eb("c.youtube_id", "is", null),
        eb("c.outcome", "=", "captions"),
        eb.and([
          eb("m.start_at", ">", at(RECENT_DAYS)),
          eb("c.checked_at", "<", at(RECENT_RECHECK_DAYS)),
        ]),
        eb("c.checked_at", "<", at(OLD_RECHECK_DAYS)),
      ]),
    )
    .orderBy("m.start_at", "desc")
    .orderBy("a.id")
    .limit(options.limit)
    .execute();
}

/**
 * Records the outcome of one Internet Archive lookup.
 * @param db The database.
 * @param check The lookup.
 * @returns Nothing.
 */
export async function recordCaptionCheck(
  db: Db,
  check: CaptionCheckTable,
): Promise<void> {
  await db
    .insertInto("caption_check")
    .values(check)
    .onConflict((oc) =>
      oc.column("youtube_id").doUpdateSet({
        checked_at: check.checked_at,
        outcome: check.outcome,
        archive_item: check.archive_item,
        audio_file: check.audio_file,
      }),
    )
    .execute();
}

/** A stretch of a transcript, shown as one paragraph. */
export interface TranscriptPassage {
  /** Milliseconds from the start of the recording. */
  start: number;
  text: string;
}

/** Seconds of speech per paragraph on the transcript page. */
const PASSAGE_SECONDS = 60;

/**
 * Joins caption lines into paragraphs of about a minute each.
 * @param segments The lines, in order.
 * @param seconds Target length of a paragraph.
 * @returns The paragraphs, each starting where its first line starts.
 */
export function toPassages(
  segments: TranscriptSegment[],
  seconds = PASSAGE_SECONDS,
): TranscriptPassage[] {
  const passages: TranscriptPassage[] = [];
  let current: { start: number; lines: string[] } | null = null;
  for (const segment of segments) {
    if (!current || segment.start - current.start >= seconds * 1000) {
      if (current) {
        passages.push({ start: current.start, text: current.lines.join(" ") });
      }
      current = { start: segment.start, lines: [] };
    }
    current.lines.push(segment.text);
  }
  if (current) {
    passages.push({ start: current.start, text: current.lines.join(" ") });
  }
  return passages;
}

/** One transcript of a meeting, ready to show. */
export interface MeetingTranscript {
  artifactId: string;
  title: string | null;
  origin: TranscriptOrigin;
  /** Where the caption file was retrieved from. */
  sourceUrl: string;
  retrievedAt: string;
  /** The YouTube video the transcript is of, for links into the recording. */
  youtubeId: string | null;
  /** The model that made it, for a machine transcript. */
  model: string | null;
  passages: TranscriptPassage[];
}

/**
 * Loads a meeting's transcripts as paragraphs.
 * @param db The database.
 * @param meetingId The meeting.
 * @returns Its transcripts in artifact order; empty if it has none.
 */
export async function getMeetingTranscripts(
  db: Db,
  meetingId: string,
): Promise<MeetingTranscript[]> {
  const rows = await db
    .selectFrom("artifact as a")
    .innerJoin("transcript as t", "t.artifact_id", "a.id")
    .innerJoin("artifact_version as v", "v.id", "t.artifact_version_id")
    .select([
      "a.id as artifactId",
      "a.title",
      "a.origin",
      sql<string | null>`json_extract(a.extras, '$.youtubeId')`.as("youtubeId"),
      "v.source_url as sourceUrl",
      "v.retrieved_at as retrievedAt",
      "t.segments",
      "t.model",
    ])
    .where("a.meeting_id", "=", meetingId)
    .where("a.type", "=", "transcript")
    .orderBy("a.sequence")
    .orderBy("a.id")
    .execute();
  return rows.map((row) => ({
    artifactId: row.artifactId,
    title: row.title,
    origin: row.origin ?? "machine",
    youtubeId: row.youtubeId,
    model: row.model,
    sourceUrl: row.sourceUrl,
    retrievedAt: row.retrievedAt,
    passages: toPassages(
      (JSON.parse(row.segments) as [number, string][]).map(([start, text]) => ({
        start,
        text,
      })),
    ),
  }));
}
