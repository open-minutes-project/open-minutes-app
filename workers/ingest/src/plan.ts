/**
 * Shared pieces for planning an upsert: the context, collected statements,
 * and how a field change is applied when a human locked it or another source
 * owns the record (ADR 0006).
 */
import {
  matchTitleRule,
  selectInChunks,
  type Db,
  type TitleRule,
} from "@pma/db";
import type { ExternalIdentifier } from "@pma/source-sdk";
import type { CompiledQuery } from "kysely";

import type { DocumentChecker } from "./documents.ts";
import { SkipMeeting } from "./skip.ts";

/** Everything a plan needs about the run it's part of. */
export interface PlanContext {
  db: Db;
  /** Reads artifacts' content to spot changed files. */
  documents: DocumentChecker;
  source: { id: string; pluginId: string };
  runId: string;
  /** The raw payload the meeting was parsed from. */
  rawPayloadId: string | null;
  /** UTC ISO 8601. */
  now: string;
  /** `scheme\0value` → body ID, from `source_body`. */
  bodyMap: ReadonlyMap<string, string>;
  /** The source's title rules, which win over `bodyMap`. */
  titleRules: readonly TitleRule[];
}

/** Writes collected for one meeting, run together in one D1 batch. */
export type Statements = CompiledQuery[];

/** A plugin result the host refuses to store, with the reason. */
export class ImportError extends Error {
  /**
   * @param message What's wrong, in terms an admin can act on.
   */
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

/**
 * Key for an identifier in maps.
 * @param id The identifier.
 * @returns `scheme\0value`.
 */
export function idKey(id: ExternalIdentifier): string {
  return `${id.scheme}\u0000${id.value}`;
}

/**
 * Maps a plugin's body identifier to a body, through the source's mapping.
 * @param ctx The plan context.
 * @param id The body identifier the plugin emitted.
 * @returns The body ID, or null when the source doesn't map it.
 */
export function mapBody(
  ctx: PlanContext,
  id: ExternalIdentifier,
): string | null {
  return ctx.bodyMap.get(idKey(id)) ?? null;
}

/**
 * Maps a meeting's bodies, dropping ones the source doesn't map. The first
 * mapped body is the convening one. A matching title rule wins: its body
 * alone, or a skip.
 * @param ctx The plan context.
 * @param ids The meeting's body identifiers, convening body first.
 * @param title The meeting's title.
 * @returns Distinct body IDs, in order.
 */
export function mapMeetingBodies(
  ctx: PlanContext,
  ids: readonly ExternalIdentifier[],
  title: string,
): string[] {
  const rule = matchTitleRule(ctx.titleRules, title);
  if (rule?.bodyId === null) {
    throw new SkipMeeting(
      `a title rule skips titles with "${rule.titleIncludes}"`,
    );
  }
  if (rule) return [rule.bodyId];
  const bodyIds = ids
    .map((id) => mapBody(ctx, id))
    .filter((id): id is string => id !== null);
  if (bodyIds.length === 0) {
    const names = ids.map((id) => `${id.scheme} "${id.value}"`).join(", ");
    throw new SkipMeeting(`no body is mapped for ${names} in this source`);
  }
  return [...new Set(bodyIds)];
}

/**
 * Namespaces a plugin's extras under its ID (ADR 0006), keeping other
 * plugins' keys.
 * @param existing The record's current extras JSON, if any.
 * @param pluginId The plugin writing.
 * @param extras What the plugin returned, if anything.
 * @returns The new extras JSON.
 */
export function mergeExtras(
  existing: string | undefined,
  pluginId: string,
  extras: Record<string, unknown> | undefined,
): string {
  const merged = existing
    ? (JSON.parse(existing) as Record<string, unknown>)
    : {};
  if (extras === undefined || Object.keys(extras).length === 0) {
    delete merged[pluginId];
  } else {
    merged[pluginId] = extras;
  }
  return JSON.stringify(merged);
}

/**
 * Loads which fields a person locked, for a set of records.
 * @param db The database.
 * @param recordIds Records to check.
 * @returns Record ID → locked field names.
 */
export async function loadLocks(
  db: Db,
  recordIds: readonly string[],
): Promise<Map<string, Set<string>>> {
  const locks = new Map<string, Set<string>>();
  if (recordIds.length === 0) return locks;
  const rows = await selectInChunks(
    recordIds,
    async (ids) =>
      await db
        .selectFrom("field_provenance")
        .select(["record_id", "field"])
        .where("record_id", "in", ids)
        .where("locked", "=", 1)
        .execute(),
    1,
  );
  for (const row of rows) {
    const fields = locks.get(row.record_id) ?? new Set<string>();
    fields.add(row.field);
    locks.set(row.record_id, fields);
  }
  return locks;
}

/**
 * Records that this source set a field on a record another source owns.
 * @param ctx The plan context.
 * @param recordId The record.
 * @param field The field it set.
 * @returns The write.
 */
function provenance(ctx: PlanContext, recordId: string, field: string) {
  return ctx.db
    .insertInto("field_provenance")
    .values({
      record_id: recordId,
      field,
      set_by: "plugin",
      setter_id: ctx.source.id,
      set_at: ctx.now,
      locked: 0,
    })
    .onConflict((oc) =>
      oc.columns(["record_id", "field"]).doUpdateSet({
        set_by: "plugin",
        setter_id: ctx.source.id,
        set_at: ctx.now,
      }),
    )
    .compile();
}

/**
 * Works out which fields of an existing record to write. Unchanged fields are
 * skipped. A locked field keeps its value, and what the import would have
 * written is stored for review. When another source owns the record, each
 * field this source changes gets a provenance row.
 * @param ctx The plan context.
 * @param record The record and its state.
 * @param record.id Its TypeID.
 * @param record.current Its current column values.
 * @param record.ownerId The source that owns it, if any.
 * @param record.locked Fields a person locked.
 * @param next The values the import wants.
 * @param statements Where provenance writes go.
 * @returns The columns to update.
 */
export function changedFields(
  ctx: PlanContext,
  record: {
    id: string;
    current: object;
    ownerId: string | null;
    locked: ReadonlySet<string> | undefined;
  },
  next: Record<string, unknown>,
  statements: Statements,
): Record<string, unknown> {
  const set: Record<string, unknown> = {};
  const current = Object.assign({}, record.current) as Record<string, unknown>;
  const otherOwner =
    record.ownerId !== null && record.ownerId !== ctx.source.id;
  for (const [field, value] of Object.entries(next)) {
    if (current[field] === value) continue;
    if (record.locked?.has(field)) {
      statements.push(
        ctx.db
          .updateTable("field_provenance")
          .set({ pending_value: JSON.stringify(value), pending_at: ctx.now })
          .where("record_id", "=", record.id)
          .where("field", "=", field)
          .compile(),
      );
      continue;
    }
    set[field] = value;
    if (otherOwner) statements.push(provenance(ctx, record.id, field));
  }
  return set;
}

/**
 * Adds identifiers for a record, leaving ones it already has.
 * @param ctx The plan context.
 * @param recordId The record.
 * @param ids Its identifiers.
 * @param statements Where the inserts go.
 */
export function addIdentifiers(
  ctx: PlanContext,
  recordId: string,
  ids: readonly ExternalIdentifier[],
  statements: Statements,
): void {
  if (ids.length === 0) return;
  statements.push(
    ctx.db
      .insertInto("external_identifier")
      .values(
        ids.map((id) => ({
          scheme: id.scheme,
          value: id.value,
          record_id: recordId,
        })),
      )
      .onConflict((oc) => oc.columns(["scheme", "value"]).doNothing())
      .compile(),
  );
}

/**
 * Finds the records some identifiers already point at.
 * @param db The database.
 * @param ids The identifiers.
 * @param prefix Only records of this type, such as `"meeting_"`.
 * @returns Distinct record IDs.
 */
export async function findByIdentifiers(
  db: Db,
  ids: readonly ExternalIdentifier[],
  prefix: string,
): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .selectFrom("external_identifier")
    .select("record_id")
    .where((eb) =>
      eb.or(
        ids.map((id) =>
          eb.and([eb("scheme", "=", id.scheme), eb("value", "=", id.value)]),
        ),
      ),
    )
    .execute();
  return [
    ...new Set(
      rows.map((r) => r.record_id).filter((id) => id.startsWith(prefix)),
    ),
  ];
}
