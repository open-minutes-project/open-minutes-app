/**
 * What the admin transcription page shows and does: the engine new jobs go
 * to, queue counts, recent jobs, and redoing transcripts with another engine.
 */
import { sql } from "kysely";

import { getMeta, type Db } from "./index.ts";
import { setMeta } from "./notices.ts";
import type {
  TranscriptionAudioSource,
  TranscriptionEngine,
  TranscriptionJobStatus,
} from "./schema.ts";

/** Every engine, in the order the admin page lists them. */
export const TRANSCRIPTION_ENGINES: readonly TranscriptionEngine[] = [
  "workers-ai",
  "cohere-api",
  "worker",
];

const ENGINE_KEY = "transcription_engine";

/**
 * Whether a string names an engine.
 * @param value The string.
 * @returns True for an engine.
 */
export function isTranscriptionEngine(
  value: unknown,
): value is TranscriptionEngine {
  return TRANSCRIPTION_ENGINES.includes(value as TranscriptionEngine);
}

/**
 * The engine new jobs go to, as an admin chose it.
 * @param db The database.
 * @returns The engine; Workers AI until one is chosen.
 */
export async function getTranscriptionEngine(
  db: Db,
): Promise<TranscriptionEngine> {
  const value = await getMeta(db, ENGINE_KEY);
  return isTranscriptionEngine(value) ? value : "workers-ai";
}

/**
 * Chooses the engine new jobs go to.
 * @param db The database.
 * @param engine The engine.
 * @returns Nothing.
 */
export async function setTranscriptionEngine(
  db: Db,
  engine: TranscriptionEngine,
): Promise<void> {
  await setMeta(db, ENGINE_KEY, engine);
}

/**
 * Moves every machine transcription another engine made, or is waiting
 * for, to the chosen engine's queue, so it makes them again. Each new
 * transcript replaces the old text; only the old version's hash is kept.
 * @param db The database.
 * @param engine The engine to redo them with.
 * @param now The current time.
 * @returns How many were queued.
 */
export async function requeueForEngine(
  db: Db,
  engine: TranscriptionEngine,
  now: Date,
): Promise<number> {
  const waiting = db
    .updateTable("transcription_job")
    .set({
      status: "queued",
      engine,
      workflow_id: "",
      started_at: now.toISOString(),
      finished_at: null,
      error: null,
      worker_id: null,
      lease_until: null,
      attempts: 0,
      job_run_id: null,
    })
    .where("engine", "!=", engine)
    .where("status", "in", ["queued", "done", "failed"]);
  const result =
    engine === "worker"
      ? await waiting
          .where((eb) =>
            eb.or([
              eb("audio_source", "=", "youtube"),
              eb("audio_seconds", ">", 0),
            ]),
          )
          .executeTakeFirst()
      : await waiting
          .where("audio_source", "=", "archive")
          .where("audio_seconds", ">", 0)
          .executeTakeFirst();
  return Number(result.numUpdatedRows);
}

/** One job, as the admin page lists it. */
export interface TranscriptionJobRow {
  youtubeId: string;
  audioSource: TranscriptionAudioSource;
  status: TranscriptionJobStatus;
  engine: TranscriptionEngine;
  model: string | null;
  audioSeconds: number;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
  workerName: string | null;
}

/**
 * Counts jobs by engine and status, and lists the latest.
 * @param db The database.
 * @param limit How many recent jobs to list.
 * @returns The counts and jobs.
 */
export async function getTranscriptionOverview(
  db: Db,
  limit = 30,
): Promise<{
  counts: {
    engine: TranscriptionEngine;
    status: TranscriptionJobStatus;
    jobs: number;
    seconds: number;
  }[];
  recent: TranscriptionJobRow[];
}> {
  const counts = await db
    .selectFrom("transcription_job")
    .select(["engine", "status"])
    .select((eb) => [
      eb.fn.countAll<number>().as("jobs"),
      sql<number>`coalesce(sum(audio_seconds), 0)`.as("seconds"),
    ])
    .groupBy(["engine", "status"])
    .orderBy("engine")
    .orderBy("status")
    .execute();
  const recent = await db
    .selectFrom("transcription_job as j")
    .leftJoin("transcription_worker as w", "w.id", "j.worker_id")
    .select([
      "j.youtube_id as youtubeId",
      "j.audio_source as audioSource",
      "j.status",
      "j.engine",
      "j.model",
      "j.audio_seconds as audioSeconds",
      "j.started_at as startedAt",
      "j.finished_at as finishedAt",
      "j.error",
      "w.name as workerName",
    ])
    .orderBy(sql`coalesce(j.finished_at, j.started_at)`, "desc")
    .limit(limit)
    .execute();
  return {
    counts: counts.map((c) =>
      Object.assign(c, { jobs: Number(c.jobs), seconds: Number(c.seconds) }),
    ),
    recent,
  };
}
