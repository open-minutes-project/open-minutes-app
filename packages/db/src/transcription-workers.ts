/**
 * Transcription workers: computers an admin lets claim jobs, such as their
 * own Mac. Each has a token, shown once; only its hash is kept.
 */
import type { Db } from "./index.ts";
import { sha256Hex } from "./transcript-save.ts";
import { newTypeId } from "./typeid.ts";

/** Every token starts with this, so it's recognizable if it leaks. */
const TOKEN_PREFIX = "omtw_";

/** A worker, as the admin page lists it. */
export interface TranscriptionWorker {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string | null;
  revokedAt: string | null;
}

/**
 * A random token.
 * @returns The prefix and 32 random bytes, base64url.
 */
function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const base64 = btoa(String.fromCodePoint(...bytes));
  return (
    TOKEN_PREFIX +
    base64.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")
  );
}

/**
 * Adds a worker.
 * @param db The database.
 * @param worker Its name, who added it, and when.
 * @param worker.name Such as "Hunter's Mac".
 * @param worker.createdBy The admin's user ID.
 * @param worker.now The current time.
 * @returns Its ID and token. The token can't be read again.
 */
export async function createTranscriptionWorker(
  db: Db,
  worker: { name: string; createdBy: string | null; now: Date },
): Promise<{ id: string; token: string }> {
  const id = newTypeId("transcription_worker");
  const token = newToken();
  await db
    .insertInto("transcription_worker")
    .values({
      id,
      name: worker.name,
      token_hash: await sha256Hex(token),
      created_by: worker.createdBy,
      created_at: worker.now.toISOString(),
      last_seen_at: null,
      revoked_at: null,
    })
    .execute();
  return { id, token };
}

/**
 * Lists workers, newest first.
 * @param db The database.
 * @returns Every worker, revoked ones included.
 */
export async function listTranscriptionWorkers(
  db: Db,
): Promise<TranscriptionWorker[]> {
  return await db
    .selectFrom("transcription_worker")
    .select([
      "id",
      "name",
      "created_at as createdAt",
      "last_seen_at as lastSeenAt",
      "revoked_at as revokedAt",
    ])
    .orderBy("created_at", "desc")
    .execute();
}

/**
 * Revokes a worker's token. Any job it holds goes back to the queue when its
 * lease runs out.
 * @param db The database.
 * @param id The worker.
 * @param now The current time.
 * @returns Whether a worker was revoked.
 */
export async function revokeTranscriptionWorker(
  db: Db,
  id: string,
  now: Date,
): Promise<boolean> {
  const result = await db
    .updateTable("transcription_worker")
    .set({ revoked_at: now.toISOString() })
    .where("id", "=", id)
    .where("revoked_at", "is", null)
    .executeTakeFirst();
  return result.numUpdatedRows > 0n;
}

/**
 * Finds the worker a token belongs to, and notes that it was seen.
 * @param db The database.
 * @param token The bearer token.
 * @param now The current time.
 * @returns The worker, or undefined for an unknown or revoked token.
 */
export async function authenticateTranscriptionWorker(
  db: Db,
  token: string,
  now: Date,
): Promise<{ id: string; name: string } | undefined> {
  if (!token.startsWith(TOKEN_PREFIX)) return undefined;
  const worker = await db
    .selectFrom("transcription_worker")
    .select(["id", "name"])
    .where("token_hash", "=", await sha256Hex(token))
    .where("revoked_at", "is", null)
    .executeTakeFirst();
  if (!worker) return undefined;
  await db
    .updateTable("transcription_worker")
    .set({ last_seen_at: now.toISOString() })
    .where("id", "=", worker.id)
    .execute();
  return worker;
}

/**
 * Whether a transcription worker is connected to do a redo.
 * @param db The database.
 * @returns True with at least one worker that isn't revoked.
 */
export async function hasTranscriptionWorker(db: Db): Promise<boolean> {
  const row = await db
    .selectFrom("transcription_worker")
    .select("id")
    .where("revoked_at", "is", null)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}
