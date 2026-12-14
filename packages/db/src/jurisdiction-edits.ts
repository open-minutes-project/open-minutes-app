/** Admin edits to jurisdictions (places): validation, locks and audit events. */
import type { CompiledQuery } from "kysely";

import { buildAuditEvent } from "./audit.ts";
import {
  asFormRecord,
  buildFieldLock,
  checkDateRange,
  firstEditError,
  formString,
  isValidIanaTimeZone,
  isValidPartialDate,
  isValidWebUrl,
  optionalDateRange,
  optionalDescription,
  optionalWebUrl,
  requiredText,
  type EditContext,
  type EditErrors,
} from "./edit-utils.ts";
import type { Db } from "./index.ts";
import type { JurisdictionClassification } from "./schema.ts";

/** Coded place kinds an admin can choose. */
export const JURISDICTION_CLASSIFICATIONS: readonly JurisdictionClassification[] =
  [
    "state",
    "county",
    "city",
    "township",
    "school_district",
    "special_district",
    "regional",
    "tribal",
  ];

/** Jurisdiction fields an admin may edit. */
export const JURISDICTION_EDIT_FIELDS = [
  "name",
  "classification",
  "description",
  "url",
  "time_zone",
  "founding_date",
  "dissolution_date",
] as const;

export type JurisdictionEditField = (typeof JURISDICTION_EDIT_FIELDS)[number];

/** A jurisdiction's editable values. */
export interface JurisdictionEditValues {
  name: string;
  classification: JurisdictionClassification;
  description: string | null;
  url: string | null;
  time_zone: string;
  founding_date: string | null;
  dissolution_date: string | null;
}

/** An admin's changes to a jurisdiction. */
export type JurisdictionEditChanges = Partial<JurisdictionEditValues>;

export const JURISDICTION_DATE_ORDER_ERROR =
  "The dissolved date can't come before the founded date";

/**
 * Reads and validates a jurisdiction form into normalized changes.
 * @param form The submitted form object.
 * @param errors Errors to add to.
 * @returns The normalized changes.
 */
function readJurisdictionEdit(
  form: Record<string, unknown>,
  errors: EditErrors,
): Required<JurisdictionEditChanges> {
  const name = requiredText(
    formString(form, "name"),
    errors,
    "name",
    "place's name",
  );
  const classification = formString(form, "classification");
  if (
    !JURISDICTION_CLASSIFICATIONS.includes(
      classification as JurisdictionClassification,
    )
  ) {
    errors.classification = "Choose a valid type";
  }
  const description = optionalDescription(
    formString(form, "description"),
    errors,
    "description",
  );
  const url = optionalWebUrl(formString(form, "url"), errors, "url");
  const timeZone = formString(form, "timeZone");
  if (!timeZone || !isValidIanaTimeZone(timeZone)) {
    errors.timeZone = "Choose a valid time zone";
  }
  const { foundingDate, dissolutionDate } = optionalDateRange(
    form,
    errors,
    JURISDICTION_DATE_ORDER_ERROR,
  );
  return {
    name,
    classification: classification as JurisdictionClassification,
    description,
    url,
    time_zone: timeZone,
    founding_date: foundingDate,
    dissolution_date: dissolutionDate,
  };
}

/**
 * Reads and checks the admin jurisdiction form.
 * @param input The posted form values.
 * @returns Normalized changes, or field-specific errors.
 */
export function normalizeAdminJurisdictionEdit(
  input: unknown,
):
  | { ok: true; changes: Required<JurisdictionEditChanges> }
  | { ok: false; errors: EditErrors } {
  const errors: EditErrors = {};
  const changes = readJurisdictionEdit(asFormRecord(input), errors);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, changes };
}

/**
 * A jurisdiction's current values for the admin edit form.
 * @param db The database.
 * @param id A jurisdiction TypeID.
 * @returns The values, or undefined when there's no such place.
 */
export async function jurisdictionEditValues(
  db: Db,
  id: string,
): Promise<JurisdictionEditValues | undefined> {
  return await db
    .selectFrom("jurisdiction")
    .select([
      "name",
      "classification",
      "description",
      "url",
      "time_zone",
      "founding_date",
      "dissolution_date",
    ])
    .where("id", "=", id)
    .executeTakeFirst();
}

/**
 * Which editable jurisdiction fields differ from the current values.
 * @param current Values now.
 * @param changes Proposed values.
 * @returns Changed fields in canonical order.
 */
export function changedJurisdictionFields(
  current: JurisdictionEditValues,
  changes: JurisdictionEditChanges,
): JurisdictionEditField[] {
  return JURISDICTION_EDIT_FIELDS.filter((field) => {
    if (!(field in changes)) return false;
    return (changes[field] ?? null) !== (current[field] ?? null);
  });
}

/**
 * Checks a normalized jurisdiction change set.
 * @param current The place's values now.
 * @param changes Proposed changes.
 * @returns Field-specific errors; empty when valid.
 */
export function validateAdminJurisdictionChanges(
  current: JurisdictionEditValues,
  changes: JurisdictionEditChanges,
): EditErrors {
  const errors: EditErrors = {};
  const next = { ...current, ...changes };
  if (!next.name.trim()) errors.name = "Enter the place's name";
  else if (next.name.trim().length > 300) errors.name = "Shorten the name";
  if (!JURISDICTION_CLASSIFICATIONS.includes(next.classification)) {
    errors.classification = "Choose a valid type";
  }
  if ((next.description?.length ?? 0) > 5000) {
    errors.description = "Shorten the description";
  }
  if (next.url !== null && !isValidWebUrl(next.url)) {
    errors.url =
      "Enter a complete web address starting with http:// or https://";
  }
  if (!isValidIanaTimeZone(next.time_zone)) {
    errors.timeZone = "Choose a valid time zone";
  }
  if (next.founding_date !== null && !isValidPartialDate(next.founding_date)) {
    errors.foundingDate = "Enter a valid founded date";
  }
  if (
    next.dissolution_date !== null &&
    !isValidPartialDate(next.dissolution_date)
  ) {
    errors.dissolutionDate = "Enter a valid dissolved date";
  }
  checkDateRange(
    next.founding_date,
    next.dissolution_date,
    errors,
    "dissolutionDate",
    JURISDICTION_DATE_ORDER_ERROR,
  );
  return errors;
}

/**
 * Builds the statements for an admin's direct jurisdiction edit: update the
 * row, lock every changed field, and record one audit event per field.
 * @param db The database.
 * @param id The jurisdiction.
 * @param changes The new values.
 * @param context Who, why and when.
 * @returns Statements, empty when nothing changes; undefined when missing.
 */
export async function buildAdminJurisdictionEdit(
  db: Db,
  id: string,
  changes: JurisdictionEditChanges,
  context: EditContext,
): Promise<CompiledQuery[] | undefined> {
  const current = await jurisdictionEditValues(db, id);
  if (!current) return undefined;
  const next = { ...current, ...changes };
  const problem = firstEditError(
    validateAdminJurisdictionChanges(current, changes),
  );
  if (problem) throw new Error(problem);
  const changed = changedJurisdictionFields(current, changes);
  if (changed.length === 0) return [];
  const statements: CompiledQuery[] = [
    db
      .updateTable("jurisdiction")
      .set({
        name: next.name,
        classification: next.classification,
        description: next.description,
        url: next.url,
        time_zone: next.time_zone,
        founding_date: next.founding_date,
        dissolution_date: next.dissolution_date,
        updated_at: context.now,
      })
      .where("id", "=", id)
      .compile(),
  ];
  for (const field of changed) {
    statements.push(
      buildFieldLock(db, id, field, context),
      buildAuditEvent(db, {
        actor: context.actor,
        action: "jurisdiction.edit",
        targetId: id,
        field,
        before: current[field],
        after: next[field],
        now: context.now,
      }),
    );
  }
  return statements;
}
