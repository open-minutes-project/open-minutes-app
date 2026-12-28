/**
 * Redoing machine transcripts: which recordings they came from, and queueing
 * those for a transcription worker, which labels speakers. A body's redo covers
 * only transcripts without labels; one meeting can also be redone when it has
 * them, since the worker's labels improve. The new text replaces the old when
 * the worker posts it back; if the job fails, the old transcript stays.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { sql } from "kysely";

import type { Actor } from "./audit.ts";
import type { Db } from "./index.ts";
import { ActiveJobRunError, jobDedupKeyForRecording } from "./job-run-types.ts";
import { createJobRun, failJobRun } from "./job-runs.ts";
import {
  audioOf,
  queueTranscriptionJob,
  type QueuedRecording,
} from "./transcription-queue.ts";

/** The most recordings one request queues. */
export const REDO_LIMIT = 100;

/** Which transcripts to look at. */
export type TranscriptScope = { meetingId: string } | { bodyId: string };

/**
 * Which transcripts to redo: those without speaker labels, or with `again`,
 * one meeting's labeled ones too.
 */
export type RedoScope =
  | { meetingId: string; again?: boolean }
  | { bodyId: string };

/** What a redo would do for a meeting: add speaker labels, or replace them. */
export type RedoKind = "add_labels" | "again";

/** A recording with a machine transcript. */
export interface TranscribedRecording {
  youtubeId: string;
  /** Its latest meeting; the redone transcript goes to all of them. */
  meetingId: string;
  /** Whether a transcription of it is waiting or under way. */
  active: boolean;
  /** Whether the transcript has speaker labels. */
  labeled: boolean;
  /** The audio its last transcription used. */
  audio: QueuedRecording;
}

/** A public body's machine transcripts without speaker labels. */
export interface UnlabeledBody {
  id: string;
  name: string;
  jurisdiction: string;
  /** Distinct recordings; several meetings can share one. */
  recordings: number;
  /** How many of those are waiting for a worker or being transcribed. */
  active: number;
  /** Known audio length; YouTube recordings don't have one. */
  audioSeconds: number;
  /** Recordings whose length isn't known. */
  unknownLength: number;
}

/** What a redo request did. */
export interface RedoResult {
  /** Recordings queued now. */
  queued: number;
  /** Recordings still to redo and not queued, past the limit. */
  remaining: number;
}

/** The model that labeled a transcript's speakers, null without labels. */
const diarizer = sql<string | null>`json_extract(a.extras, '$.diarizer')`;

/**
 * Selects machine transcripts with their recordings' last jobs. A caption file
 * has no model, so it never counts.
 * @param db The database.
 * @returns The query, without columns.
 */
function machineTranscripts(db: Db) {
  return db
    .selectFrom("artifact as a")
    .innerJoin("transcript as t", "t.artifact_id", "a.id")
    .innerJoin("transcription_job as j", (join) =>
      join.on(
        "j.youtube_id",
        "=",
        sql<string>`json_extract(a.extras, '$.youtubeId')`,
      ),
    )
    .innerJoin("meeting as m", "m.id", "a.meeting_id")
    .where("a.type", "=", "transcript")
    .where("a.origin", "=", "machine")
    .where("t.model", "is not", null);
}

/**
 * Lists the recordings behind a meeting's or a body's machine transcripts,
 * newest meeting first, each once.
 * @param db The database.
 * @param scope The meeting or body.
 * @returns The recordings.
 */
export async function listTranscribedRecordings(
  db: Db,
  scope: TranscriptScope,
): Promise<TranscribedRecording[]> {
  const base = machineTranscripts(db);
  const scoped =
    "meetingId" in scope
      ? base.where("a.meeting_id", "=", scope.meetingId)
      : base.where("a.meeting_id", "in", (eb) =>
          eb
            .selectFrom("meeting_body")
            .select("meeting_id")
            .where("body_id", "=", scope.bodyId),
        );
  const rows = await scoped
    .select([
      "j.youtube_id as youtubeId",
      "a.meeting_id as meetingId",
      diarizer.as("diarizer"),
      "j.status",
      "j.audio_source as audioSource",
      "j.archive_item as archiveItem",
      "j.audio_file as audioFile",
      "j.audio_seconds as audioSeconds",
    ])
    .orderBy("m.start_at", "desc")
    .orderBy("a.id")
    .execute();
  const recordings = new Map<string, TranscribedRecording>();
  for (const row of rows) {
    const known = recordings.get(row.youtubeId);
    if (known) {
      // Labeled only when every meeting's copy is.
      known.labeled &&= row.diarizer !== null;
      continue;
    }
    recordings.set(row.youtubeId, {
      youtubeId: row.youtubeId,
      meetingId: row.meetingId,
      active: row.status === "queued" || row.status === "running",
      labeled: row.diarizer !== null,
      audio: audioOf(row),
    });
  }
  return [...recordings.values()];
}

/**
 * Lists the public bodies with unlabeled machine transcripts, most first. A
 * joint meeting's recording counts for each of its bodies.
 * @param db The database.
 * @returns The bodies.
 */
export async function listUnlabeledBodies(db: Db): Promise<UnlabeledBody[]> {
  const perRecording = machineTranscripts(db)
    .where(diarizer, "is", null)
    .innerJoin("meeting_body as mb", "mb.meeting_id", "a.meeting_id")
    .select([
      "mb.body_id",
      "j.youtube_id",
      "j.status",
      "j.audio_source",
      "j.audio_seconds",
    ])
    .distinct();
  const rows = await db
    .selectFrom(perRecording.as("r"))
    .innerJoin("body as b", "b.id", "r.body_id")
    .innerJoin("jurisdiction as p", "p.id", "b.jurisdiction_id")
    .select(({ fn }) => [
      "b.id",
      "b.name",
      "p.name as jurisdiction",
      fn.countAll<number>().as("recordings"),
      sql<number>`sum(r.status IN ('queued', 'running'))`.as("active"),
      fn.sum<number>("r.audio_seconds").as("audioSeconds"),
      sql<number>`sum(r.audio_seconds = 0)`.as("unknownLength"),
    ])
    .groupBy("b.id")
    .orderBy("recordings", "desc")
    .orderBy("b.name")
    .execute();
  return rows;
}

/**
 * Queues one recording for a worker, with a run in Activity. The run starts
 * as running, like any transcription waiting for a worker, because canceling
 * a queued run wouldn't take the job out of the worker's queue.
 * @param d1 The D1 binding.
 * @param db The database.
 * @param recording The recording.
 * @param actor The admin.
 * @param now The current time.
 * @returns False when the recording already has an active run.
 */
async function queueRedo(
  d1: D1Database,
  db: Db,
  recording: TranscribedRecording,
  actor: Actor,
  now: Date,
): Promise<boolean> {
  const at = now.toISOString();
  let runId: string;
  try {
    runId = await createJobRun(d1, {
      kind: "transcription",
      trigger: "manual",
      targetId: recording.meetingId,
      requestedBy: actor,
      dedupKey: jobDedupKeyForRecording(recording.youtubeId),
      summary: { outcome: "queued_for_worker", engine: "worker" },
      queuedAt: at,
      status: "running",
      deadlineAt: null,
    });
  } catch (error) {
    if (error instanceof ActiveJobRunError) return false;
    throw error;
  }
  try {
    await queueTranscriptionJob(db, recording.audio, "worker", now, runId);
  } catch (error) {
    await failJobRun(db, runId, {
      error: "Couldn't queue the recording for a worker",
      at,
    });
    throw error;
  }
  return true;
}

/**
 * What redoing a meeting's machine transcripts would do.
 * @param recordings The meeting's recordings.
 * @returns The kind of redo, or null with nothing that can be redone now.
 */
export function redoKind(recordings: TranscribedRecording[]): RedoKind | null {
  const waiting = recordings.filter((r) => !r.active);
  if (waiting.length === 0) return null;
  return waiting.some((r) => !r.labeled) ? "add_labels" : "again";
}

/**
 * Queues a meeting's or a body's recordings to be transcribed again with
 * speaker labels, newest first, up to REDO_LIMIT at a time. Labeled ones are
 * left alone unless the scope asks for one meeting `again`, and so are
 * recordings already waiting or under way.
 * @param d1 The D1 binding.
 * @param db The database.
 * @param scope The meeting or body.
 * @param request Who asked, and when.
 * @param request.actor The admin.
 * @param request.now The current time.
 * @returns How many were queued, and how many are left.
 */
export async function redoWithSpeakerLabels(
  d1: D1Database,
  db: Db,
  scope: RedoScope,
  request: { actor: Actor; now: Date },
): Promise<RedoResult> {
  const again = "meetingId" in scope && scope.again === true;
  const waiting = (await listTranscribedRecordings(db, scope)).filter(
    (recording) => !recording.active && (again || !recording.labeled),
  );
  let queued = 0;
  for (const recording of waiting.slice(0, REDO_LIMIT)) {
    // oxlint-disable-next-line no-await-in-loop -- each run and its audit event are one D1 batch
    if (await queueRedo(d1, db, recording, request.actor, request.now)) {
      queued += 1;
    }
  }
  return { queued, remaining: Math.max(0, waiting.length - REDO_LIMIT) };
}
