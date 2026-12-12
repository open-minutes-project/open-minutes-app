/**
 * Per-field provenance (ADR 0006): rows only for fields set by someone other
 * than the record's owning source. The import host and admin edits write
 * these; plugins never do.
 */
import type { Db } from "./index.ts";
import type { SetBy } from "./schema.ts";

export interface FieldProvenance {
  field: string;
  setBy: SetBy;
  setterId: string;
  setAt: string;
  locked: boolean;
  /** The value an import skipped because the field was locked. */
  pendingValue: unknown;
  pendingAt: string | null;
}

/**
 * Records who set a field. A human edit (`user` or `moderator`) locks the
 * field so imports stop overwriting it; a plugin write never unlocks one.
 * @param db The database.
 * @param change The record, field, and who set it.
 * @param change.recordId The record's TypeID.
 * @param change.field The column name, such as `"name"`.
 * @param change.setBy Who set it.
 * @param change.setterId The source's TypeID for a plugin, else the user's ID.
 * @returns Nothing.
 */
export async function recordFieldSet(
  db: Db,
  change: { recordId: string; field: string; setBy: SetBy; setterId: string },
): Promise<void> {
  const locked = change.setBy === "plugin" ? 0 : 1;
  await db
    .insertInto("field_provenance")
    .values({
      record_id: change.recordId,
      field: change.field,
      set_by: change.setBy,
      setter_id: change.setterId,
      locked,
    })
    .onConflict((oc) =>
      oc.columns(["record_id", "field"]).doUpdateSet((eb) => ({
        set_by: eb.ref("excluded.set_by"),
        setter_id: eb.ref("excluded.setter_id"),
        set_at: eb.ref("excluded.set_at"),
        locked: eb.ref("excluded.locked"),
        pending_value: null,
        pending_at: null,
      })),
    )
    .execute();
}

/**
 * Lists a record's provenance rows, by field name.
 * @param db The database.
 * @param recordId The record's TypeID.
 * @returns One entry per field with provenance; empty when every field came
 *   from the owning source.
 */
export async function listFieldProvenance(
  db: Db,
  recordId: string,
): Promise<FieldProvenance[]> {
  const rows = await db
    .selectFrom("field_provenance")
    .selectAll()
    .where("record_id", "=", recordId)
    .orderBy("field")
    .execute();
  return rows.map((row) => ({
    field: row.field,
    setBy: row.set_by,
    setterId: row.setter_id,
    setAt: row.set_at,
    locked: row.locked === 1,
    pendingValue:
      row.pending_value === null ? null : JSON.parse(row.pending_value),
    pendingAt: row.pending_at,
  }));
}
