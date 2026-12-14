/** Shared validation and statement-building helpers for admin edits. */
import type { CompiledQuery } from "kysely";

import type { Actor } from "./audit.ts";
import type { Db } from "./index.ts";

/** Field-specific problems with an edit form, for the page to show inline. */
export type EditErrors = Partial<Record<string, string>>;

/** How an edit came about, for provenance and the audit trail. */
export interface EditContext {
  /** The admin applying it. */
  actor: Actor;
  /** The proposal it came from; omit for an admin's own edit. */
  proposal?: { id: string; proposedBy: string } | undefined;
  note?: string | null;
  evidenceUrl?: string | null;
  now: string;
}

/**
 * Builds the statement that marks a field as set by a person and locks it
 * against imports (ADR 0006). An approved proposal is the proposer's (`user`);
 * an admin's own edit is `moderator`.
 * @param db The database.
 * @param id The record.
 * @param field The column.
 * @param context Who, and when.
 * @returns The statement.
 */
export function buildFieldLock(
  db: Db,
  id: string,
  field: string,
  context: EditContext,
): CompiledQuery {
  const setBy = context.proposal ? "user" : "moderator";
  const setterId = context.proposal?.proposedBy ?? context.actor.id;
  const values = {
    set_by: setBy,
    setter_id: setterId,
    set_at: context.now,
    locked: 1,
  } as const;
  return db
    .insertInto("field_provenance")
    .values({ record_id: id, field, ...values })
    .onConflict((oc) =>
      oc
        .columns(["record_id", "field"])
        .doUpdateSet({ ...values, pending_value: null, pending_at: null }),
    )
    .compile();
}

/**
 * Views untrusted submitted input as a plain form record.
 * @param input The submitted value.
 * @returns The object, or an empty object when it isn't a record.
 */
export function asFormRecord(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
}

/**
 * Reads one trimmed string field from submitted form input.
 * @param form The submitted form object.
 * @param key Its field name.
 * @returns The trimmed string, or an empty string when absent or not text.
 */
export function formString(form: Record<string, unknown>, key: string): string {
  return typeof form[key] === "string" ? form[key].trim() : "";
}

/**
 * Checks a required text field and records its problem when invalid.
 * @param value The submitted, trimmed value.
 * @param errors Errors to add to.
 * @param key The form field name.
 * @param label The field's readable name.
 * @returns The normalized value.
 */
export function requiredText(
  value: string,
  errors: EditErrors,
  key: string,
  label: string,
): string {
  if (!value) errors[key] = `Enter the ${label}`;
  else if (value.length > 300) errors[key] = `Shorten the ${label}`;
  return value;
}

/**
 * Checks optional descriptive text and normalizes an empty value to null.
 * @param value The submitted, trimmed value.
 * @param errors Errors to add to.
 * @param key The form field name.
 * @returns The text as stored, or null when empty.
 */
export function optionalDescription(
  value: string,
  errors: EditErrors,
  key: string,
): string | null {
  if (value.length > 5000) errors[key] = "Shorten the description";
  return value || null;
}

/**
 * Checks an optional website address and normalizes an empty value to null.
 * @param value The submitted, trimmed value.
 * @param errors Errors to add to.
 * @param key The form field name.
 * @returns The address, or null when empty.
 */
export function optionalWebUrl(
  value: string,
  errors: EditErrors,
  key: string,
): string | null {
  if (value && !isValidWebUrl(value)) {
    errors[key] =
      "Enter a complete web address starting with http:// or https://";
  }
  return value || null;
}

/**
 * Checks an optional partial ISO date and normalizes an empty value to null.
 * @param value The submitted, trimmed value.
 * @param errors Errors to add to.
 * @param key The form field name.
 * @param label The field's readable name.
 * @returns The date, or null when empty.
 */
export function optionalPartialDate(
  value: string,
  errors: EditErrors,
  key: string,
  label: string,
): string | null {
  if (value && !isValidPartialDate(value)) {
    errors[key] = `Enter ${label} as YYYY, YYYY-MM, or YYYY-MM-DD`;
  }
  return value || null;
}

/**
 * Checks that an ending partial date does not come before its starting date.
 * @param start The starting date, if present.
 * @param end The ending date, if present.
 * @param errors Errors to add to.
 * @param key The ending field's form name.
 * @param message The inline error to show when reversed.
 * @returns Nothing.
 */
export function checkDateRange(
  start: string | null,
  end: string | null,
  errors: EditErrors,
  key: string,
  message: string,
): void {
  if (start && end && comparePartialDates(end, start) < 0) {
    errors[key] = message;
  }
}

/**
 * Reads an optional founded/dissolved date pair from a record form.
 * @param form The submitted form.
 * @param errors Errors to add to.
 * @param orderMessage The inline error for a reversed pair.
 * @returns The normalized founding and dissolution dates.
 */
export function optionalDateRange(
  form: Record<string, unknown>,
  errors: EditErrors,
  orderMessage: string,
): { foundingDate: string | null; dissolutionDate: string | null } {
  const foundingDate = optionalPartialDate(
    formString(form, "foundingDate"),
    errors,
    "foundingDate",
    "the founded date",
  );
  const dissolutionDate = optionalPartialDate(
    formString(form, "dissolutionDate"),
    errors,
    "dissolutionDate",
    "the dissolved date",
  );
  checkDateRange(
    foundingDate,
    dissolutionDate,
    errors,
    "dissolutionDate",
    orderMessage,
  );
  return { foundingDate, dissolutionDate };
}

/**
 * Returns the first readable problem in a validation result.
 * @param errors Field errors from a write plan.
 * @returns The first message, or undefined when there are none.
 */
export function firstEditError(errors: EditErrors): string | undefined {
  return Object.values(errors)[0];
}

/**
 * Whether a string is an IANA time zone accepted by `Intl`.
 * @param value The candidate time zone.
 * @returns `true` when it can format dates in that zone.
 */
export function isValidIanaTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether a date is valid as `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`.
 * @param value The candidate date.
 * @returns `true` for a real calendar date.
 */
export function isValidPartialDate(value: string): boolean {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/u.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : 1;
  const day = match[3] ? Number(match[3]) : 1;
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Expands a partial date to the first day of its earliest possible period.
 * @param value A `YYYY`, `YYYY-MM`, or `YYYY-MM-DD` date.
 * @returns A full `YYYY-MM-DD` date for lexical comparison.
 */
function expandPartialDate(value: string): string {
  const [year, month = "01", day = "01"] = value.split("-");
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/**
 * Compares two partial dates as the earliest instant their known parts allow.
 * @param left First date.
 * @param right Second date.
 * @returns Negative when `left` is earlier, positive when later, zero if equal.
 */
export function comparePartialDates(left: string, right: string): number {
  return expandPartialDate(left).localeCompare(expandPartialDate(right));
}

/**
 * Whether a string is a parseable UTC/ISO 8601 instant.
 * @param value The candidate instant.
 * @returns `true` when `Date.parse` understands it.
 */
export function isValidInstant(value: string): boolean {
  return Number.isFinite(Date.parse(value));
}

/**
 * Whether a string is a complete HTTP or HTTPS web address.
 * @param value The candidate address.
 * @returns `true` when it has an allowed protocol and a host.
 */
export function isValidWebUrl(value: string): boolean {
  if (value.length > 2000) return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.hostname !== ""
    );
  } catch {
    return false;
  }
}
