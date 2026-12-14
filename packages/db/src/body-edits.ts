/** Admin edits to public bodies: validation, field locks, and audit events. */
import type { CompiledQuery } from "kysely";

import { buildAuditEvent } from "./audit.ts";
import { bodyParentError } from "./body-parents.ts";
import {
  asFormRecord,
  buildFieldLock,
  checkDateRange,
  firstEditError,
  formString,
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
import type { BodyClassification } from "./schema.ts";
import { parseTypeId } from "./typeid.ts";

/** Coded body kinds an admin can choose. */
export const BODY_CLASSIFICATIONS: readonly BodyClassification[] = [
  "council",
  "board",
  "commission",
  "committee",
  "subcommittee",
];

/** Body fields an admin may edit. */
export const BODY_EDIT_FIELDS = [
  "name",
  "classification",
  "description",
  "url",
  "founding_date",
  "dissolution_date",
  "parent_id",
] as const;

export type BodyEditField = (typeof BODY_EDIT_FIELDS)[number];

/** A body's editable values. */
export interface BodyEditValues {
  name: string;
  classification: BodyClassification;
  description: string | null;
  url: string | null;
  founding_date: string | null;
  dissolution_date: string | null;
  parent_id: string | null;
}

/** An admin's changes to a body. */
export type BodyEditChanges = Partial<BodyEditValues>;

export const BODY_DATE_ORDER_ERROR =
  "The dissolved date can't come before the founded date";

/**
 * Reads and validates a body form into normalized changes.
 * @param form The submitted form object.
 * @param errors Errors to add to.
 * @returns The normalized changes.
 */
function readBodyEdit(
  form: Record<string, unknown>,
  errors: EditErrors,
): Required<BodyEditChanges> {
  const name = requiredText(
    formString(form, "name"),
    errors,
    "name",
    "body's name",
  );
  const classification = formString(form, "classification");
  if (!BODY_CLASSIFICATIONS.includes(classification as BodyClassification)) {
    errors.classification = "Choose a valid type";
  }
  const description = optionalDescription(
    formString(form, "description"),
    errors,
    "description",
  );
  const url = optionalWebUrl(formString(form, "url"), errors, "url");
  const { foundingDate, dissolutionDate } = optionalDateRange(
    form,
    errors,
    BODY_DATE_ORDER_ERROR,
  );
  const parentId = formString(form, "parentId");
  if (parentId && !parseTypeId(parentId, "body")) {
    errors.parentId = "Choose a valid parent body";
  }
  return {
    name,
    classification: classification as BodyClassification,
    description,
    url,
    founding_date: foundingDate,
    dissolution_date: dissolutionDate,
    parent_id: parentId || null,
  };
}

/**
 * Reads and checks the admin body form.
 * @param input The posted form values.
 * @returns Normalized changes, or field-specific errors.
 */
export function normalizeAdminBodyEdit(
  input: unknown,
):
  | { ok: true; changes: Required<BodyEditChanges> }
  | { ok: false; errors: EditErrors } {
  const errors: EditErrors = {};
  const changes = readBodyEdit(asFormRecord(input), errors);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, changes };
}

/**
 * A body's current values for the admin edit form.
 * @param db The database.
 * @param id A body TypeID.
 * @returns The values, or undefined when there's no such body.
 */
export async function bodyEditValues(
  db: Db,
  id: string,
): Promise<BodyEditValues | undefined> {
  return await db
    .selectFrom("body")
    .select([
      "name",
      "classification",
      "description",
      "url",
      "founding_date",
      "dissolution_date",
      "parent_id",
    ])
    .where("id", "=", id)
    .executeTakeFirst();
}

/**
 * Which editable body fields differ from the current values.
 * @param current Values now.
 * @param changes Proposed values.
 * @returns Changed fields in canonical order.
 */
export function changedBodyFields(
  current: BodyEditValues,
  changes: BodyEditChanges,
): BodyEditField[] {
  return BODY_EDIT_FIELDS.filter((field) => {
    if (!(field in changes)) return false;
    return (changes[field] ?? null) !== (current[field] ?? null);
  });
}

/**
 * Checks a normalized body change set.
 * @param current The body's values now.
 * @param changes Proposed changes.
 * @returns Field-specific errors; empty when valid.
 */
export function validateAdminBodyChanges(
  current: BodyEditValues,
  changes: BodyEditChanges,
): EditErrors {
  const errors: EditErrors = {};
  const next = { ...current, ...changes };
  if (!next.name.trim()) errors.name = "Enter the body's name";
  else if (next.name.trim().length > 300) errors.name = "Shorten the name";
  if (!BODY_CLASSIFICATIONS.includes(next.classification)) {
    errors.classification = "Choose a valid type";
  }
  if ((next.description?.length ?? 0) > 5000) {
    errors.description = "Shorten the description";
  }
  if (next.url !== null && !isValidWebUrl(next.url)) {
    errors.url =
      "Enter a complete web address starting with http:// or https://";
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
    BODY_DATE_ORDER_ERROR,
  );
  if (next.parent_id !== null && !parseTypeId(next.parent_id, "body")) {
    errors.parentId = "Choose a valid parent body";
  }
  return errors;
}

/**
 * Builds the statements for an admin's direct body edit: update the row, lock
 * every changed field, and record one audit event per field.
 * @param db The database.
 * @param id The body.
 * @param changes The new values.
 * @param context Who, why and when.
 * @returns Statements, empty when nothing changes; undefined when missing.
 */
export async function buildAdminBodyEdit(
  db: Db,
  id: string,
  changes: BodyEditChanges,
  context: EditContext,
): Promise<CompiledQuery[] | undefined> {
  const current = await bodyEditValues(db, id);
  if (!current) return undefined;
  const next = { ...current, ...changes };
  const problem = firstEditError(validateAdminBodyChanges(current, changes));
  if (problem) throw new Error(problem);
  const changed = changedBodyFields(current, changes);
  if (changed.length === 0) return [];
  if (changed.includes("parent_id")) {
    const parentProblem = await bodyParentError(db, id, next.parent_id);
    if (parentProblem) throw new Error(parentProblem);
  }
  const statements: CompiledQuery[] = [
    db
      .updateTable("body")
      .set({
        name: next.name,
        classification: next.classification,
        description: next.description,
        url: next.url,
        founding_date: next.founding_date,
        dissolution_date: next.dissolution_date,
        parent_id: next.parent_id,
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
        action: "body.edit",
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
