/**
 * Reads the parts of an account's export (ADR 0027), with field names a
 * person can understand and nothing that could be used to sign in.
 */
import type { Db } from "./index.ts";
import { listPushDevices } from "./push-devices.ts";
import { listSavedSearches } from "./saved-searches.ts";
import type { ProposalKind, ProposalStatus } from "./schema-auth.ts";

/** Whose data to read, and what a reader needs to describe it. */
export interface ExportContext {
  userId: string;
  /** The site's origin, for links. */
  siteUrl: string;
}

/** Reads one section of the file. */
export type ExportReader = (db: Db, context: ExportContext) => Promise<unknown>;

const kinds: Record<ProposalKind, string> = {
  meeting: "Change to meeting details",
  press: "News article",
  report: "Problem report",
  record: "Missing record",
  channel: "Recording channel",
  place: "Public body or place to add",
  speakers: "Speakers' names",
  link: "Wrong link",
};

const outcomes: Record<ProposalStatus, string> = {
  pending: "Waiting for review",
  approved: "Approved",
  rejected: "Not accepted",
  withdrawn: "Withdrawn",
  closed: "Handled",
};

const pages: Record<string, string> = {
  meeting: "meetings",
  body: "bodies",
  jurisdiction: "jurisdictions",
};

/**
 * Links to the page a record is on.
 * @param id The record's TypeID.
 * @param siteUrl The site's origin.
 * @returns The address, or the ID for a record without a page.
 */
export function recordAddress(id: string, siteUrl: string): string {
  const folder = pages[id.slice(0, Math.max(0, id.lastIndexOf("_")))];
  return folder ? `${siteUrl}/${folder}/${id}` : id;
}

/**
 * Reads stored JSON.
 * @param text The JSON, or null.
 * @returns Its value.
 */
function parse(text: string | null): unknown {
  return text === null ? null : (JSON.parse(text) as unknown);
}

/**
 * When each sign-in began and ends. Only admins' keep an address (ADR 0026).
 * @param db The database.
 * @param context Whose data to read, and the site's origin.
 * @returns The sign-ins.
 */
export const readSignIns: ExportReader = async (db, context) =>
  await db
    .selectFrom("auth_session")
    .select([
      "created_at as began",
      "expires_at as ends",
      "ip_address as ipAddress",
      "user_agent as browser",
    ])
    .where("user_id", "=", context.userId)
    .orderBy("created_at")
    .execute();

/**
 * Each passkey's name and date.
 * @param db The database.
 * @param context Whose data to read, and the site's origin.
 * @returns The passkeys.
 */
export const readPasskeys: ExportReader = async (db, context) =>
  await db
    .selectFrom("auth_passkey")
    .select(["name", "created_at as added"])
    .where("user_id", "=", context.userId)
    .orderBy("created_at")
    .execute();

/**
 * When the recovery code was made and saved.
 * @param db The database.
 * @param context Whose data to read, and the site's origin.
 * @returns Its dates; null without a code.
 */
export const readRecoveryCode: ExportReader = async (db, context) =>
  (await db
    .selectFrom("auth_recovery_code")
    .select(["created_at as made", "confirmed_at as saved"])
    .where("user_id", "=", context.userId)
    .executeTakeFirst()) ?? null;

/**
 * The public bodies the person keeps as favorites. No dates are stored.
 * @param db The database.
 * @param context Whose data to read, and the site's origin.
 * @returns Each body's name, place and page, by name.
 */
export const readFavorites: ExportReader = async (db, context) => {
  const { userId, siteUrl } = context;
  const rows = await db
    .selectFrom("favorite_body as f")
    .innerJoin("body as b", "b.id", "f.body_id")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select(["b.id", "b.name", "j.name as place"])
    .where("f.user_id", "=", userId)
    .orderBy("b.name")
    .orderBy("j.name")
    .orderBy("b.id")
    .execute();
  return rows.map(({ id, name, place }) => ({
    name,
    place,
    address: recordAddress(id, siteUrl),
  }));
};

/**
 * The searches the person saved, with their filters.
 * @param db The database.
 * @param context Whose data to read, and the site's origin.
 * @returns The searches, in order of their words.
 */
export const readSavedSearches: ExportReader = async (db, context) => {
  const { userId, siteUrl } = context;
  const searches = await listSavedSearches(db, userId);
  return searches.map((s) => ({
    words: s.query,
    place: s.jurisdiction && recordAddress(s.jurisdiction.id, siteUrl),
    publicBody: s.body && recordAddress(s.body.id, siteUrl),
    typeOfRecord: s.artifactType,
    meetingsWithTranscript: s.transcript,
  }));
};

/**
 * Everything the person sent for review, and what became of it.
 * @param db The database.
 * @param context Whose data to read, and the site's origin.
 * @returns The suggestions and reports, oldest first.
 */
export const readSuggestions: ExportReader = async (db, context) => {
  const { userId, siteUrl } = context;
  const rows = await db
    .selectFrom("proposal")
    .selectAll()
    .where("proposed_by", "=", userId)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  return rows.map((row) => ({
    type: kinds[row.kind],
    about: recordAddress(row.target_id, siteUrl),
    suggested: parse(row.changes),
    valuesBefore: parse(row.base),
    whatYouWrote: row.reason,
    source: row.evidence_url,
    sent: row.created_at,
    outcome: outcomes[row.status],
    decided: row.reviewed_at,
    reviewersNote: row.review_note,
  }));
};

/**
 * The person's entries in the audit trail, such as published corrections.
 * @param db The database.
 * @param context Whose data to read, and the site's origin.
 * @returns The entries, oldest first.
 */
export const readActivity: ExportReader = async (db, context) => {
  const { userId, siteUrl } = context;
  const rows = await db
    .selectFrom("audit_event")
    .selectAll()
    .where("actor_id", "=", userId)
    .orderBy("at")
    .orderBy("id")
    .execute();
  return rows.map((row) => ({
    action: row.action,
    about: recordAddress(row.target_id, siteUrl),
    field: row.field,
    before: parse(row.before),
    after: parse(row.after),
    note: row.note,
    source: row.evidence_url,
    date: row.at,
  }));
};

/**
 * News articles added in the person's name.
 * @param db The database.
 * @param context Whose data to read, and the site's origin.
 * @returns The articles, oldest first.
 */
export const readNewsArticles: ExportReader = async (db, context) =>
  await db
    .selectFrom("press_item")
    .select(["headline", "outlet", "url as address", "created_at as added"])
    .where("added_by", "=", context.userId)
    .orderBy("created_at")
    .execute();

/**
 * The meetings and moments the person saved.
 * @param db The database.
 * @param context Whose data to read, and the site's origin.
 * @returns Each one's page and, for a moment, its transcript and time.
 */
export const readSaved: ExportReader = async (db, context) => {
  const { userId, siteUrl } = context;
  const rows = await db
    .selectFrom("saved_item")
    .select(["meeting_id", "artifact_id", "start_ms"])
    .where("user_id", "=", userId)
    .orderBy("meeting_id")
    .orderBy("artifact_id")
    .orderBy("start_ms")
    .execute();
  return rows.map((row) => ({
    meeting: recordAddress(row.meeting_id, siteUrl),
    moment: row.artifact_id
      ? {
          transcript: row.artifact_id,
          secondsIntoRecording: row.start_ms / 1000,
        }
      : null,
  }));
};

/**
 * When each device was added for notifications. Its address and keys are left
 * out: they reach the person's browser.
 * @param db The database.
 * @param context Whose data to read.
 * @returns The dates.
 */
export const readNotificationDevices: ExportReader = async (db, context) => {
  const devices = await listPushDevices(db, context.userId);
  return devices.map((device) => ({ added: device.addedOn }));
};
