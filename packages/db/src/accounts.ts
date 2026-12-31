/**
 * Signed-in people (ADR 0012): their roles, contributor requests, suspensions
 * and alerts. Not to be confused with `person`, someone who serves on a body.
 */
import type { CompiledQuery } from "kysely";

import { contactEmail } from "./account-email.ts";
import { buildAuditEvent, type Actor } from "./audit.ts";
import type { Db } from "./index.ts";
import { buildRemovePushDevices } from "./push-devices.ts";

/** Roles an admin can give from the people page. Admins are made by script. */
export type GrantableRole = "reader" | "contributor";

/** A signed-in person, as admins see them. */
export interface Account {
  id: string;
  name: string;
  /** Null for an account without an address (ADR 0026). */
  email: string | null;
  role: string;
  suspendedAt: string | null;
  suspendedReason: string | null;
  contributorRequest: string | null;
  contributorRequestedAt: string | null;
  createdAt: string;
}

/**
 * Lists accounts: requests to contribute first, then by email.
 * @param db The database.
 * @param id Only this account.
 * @returns The accounts.
 */
export async function listAccounts(db: Db, id?: string): Promise<Account[]> {
  const rows = await db
    .selectFrom("auth_user")
    .select([
      "id",
      "name",
      "email",
      "role",
      "suspended_at",
      "suspended_reason",
      "contributor_request",
      "contributor_requested_at",
      "created_at",
    ])
    .where("deleted_at", "is", null)
    .$if(id !== undefined, (q) => q.where("id", "=", id!))
    .orderBy((eb) =>
      eb
        .case()
        .when("contributor_requested_at", "is not", null)
        .then(0)
        .else(1)
        .end(),
    )
    .orderBy("email")
    .limit(500)
    .execute();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: contactEmail(row.email),
    role: row.role,
    suspendedAt: row.suspended_at,
    suspendedReason: row.suspended_reason,
    contributorRequest: row.contributor_request,
    contributorRequestedAt: row.contributor_requested_at,
    createdAt: row.created_at,
  }));
}

/**
 * Records a reader's request to become a contributor.
 * @param db The database.
 * @param userId The reader.
 * @param text Why, in their words.
 * @param now The time, ISO 8601.
 * @returns Nothing.
 */
export async function requestContributor(
  db: Db,
  userId: string,
  text: string,
  now: string,
): Promise<void> {
  await db
    .updateTable("auth_user")
    .set({ contributor_request: text, contributor_requested_at: now })
    .where("id", "=", userId)
    .execute();
}

/**
 * Builds the statements that change someone's role, clear any request, and
 * record it. Never touches admins: they're made and unmade by script.
 * @param db The database.
 * @param account The person and their current role.
 * @param role The new role.
 * @param actor The admin.
 * @param now The time, ISO 8601.
 * @returns The statements.
 */
export function buildSetRole(
  db: Db,
  account: Pick<Account, "id" | "role">,
  role: GrantableRole,
  actor: Actor,
  now: string,
): CompiledQuery[] {
  return [
    db
      .updateTable("auth_user")
      .set({
        role,
        contributor_request: null,
        contributor_requested_at: null,
        updated_at: now,
      })
      .where("id", "=", account.id)
      .where("role", "<>", "admin")
      .compile(),
    buildAuditEvent(db, {
      actor,
      action: "user.role",
      targetId: account.id,
      before: account.role,
      after: role,
      now,
    }),
  ];
}

/**
 * Builds the statements that suspend someone: they're signed out, can't sign
 * in again, and their pending proposals are rejected. Approved changes stay.
 * @param db The database.
 * @param userId The person.
 * @param reason Why, for the record.
 * @param actor The admin.
 * @param now The time, ISO 8601.
 * @returns The statements.
 */
export function buildSuspend(
  db: Db,
  userId: string,
  reason: string,
  actor: Actor,
  now: string,
): CompiledQuery[] {
  return [
    db
      .updateTable("auth_user")
      .set({ suspended_at: now, suspended_reason: reason, updated_at: now })
      .where("id", "=", userId)
      .where("role", "<>", "admin")
      .compile(),
    db.deleteFrom("auth_session").where("user_id", "=", userId).compile(),
    buildRemovePushDevices(db, userId),
    db
      .updateTable("proposal")
      .set({
        status: "rejected",
        reviewed_by: actor.id,
        reviewed_at: now,
        review_note: "Rejected when the proposer was suspended",
      })
      .where("proposed_by", "=", userId)
      .where("status", "=", "pending")
      .compile(),
    buildAuditEvent(db, {
      actor,
      action: "user.suspend",
      targetId: userId,
      note: reason,
      now,
    }),
  ];
}

/**
 * Builds the statements that lift a suspension.
 * @param db The database.
 * @param userId The person.
 * @param actor The admin.
 * @param now The time, ISO 8601.
 * @returns The statements.
 */
export function buildUnsuspend(
  db: Db,
  userId: string,
  actor: Actor,
  now: string,
): CompiledQuery[] {
  return [
    db
      .updateTable("auth_user")
      .set({ suspended_at: null, suspended_reason: null, updated_at: now })
      .where("id", "=", userId)
      .compile(),
    buildAuditEvent(db, {
      actor,
      action: "user.unsuspend",
      targetId: userId,
      now,
    }),
  ];
}

/** One confirmed alert, for its subscriber's account page. */
export interface AccountAlert {
  body: { id: string; name: string };
  jurisdiction: { id: string; name: string };
  /** The subscription's secret, to post to the unsubscribe route. */
  token: string;
  confirmedAt: string;
}

/**
 * Lists the confirmed alerts for a verified address.
 * @param db The database.
 * @param email The signed-in person's address.
 * @returns Their alerts, by body name.
 */
export async function listAlertsForEmail(
  db: Db,
  email: string,
): Promise<AccountAlert[]> {
  const rows = await db
    .selectFrom("email_subscription as s")
    .innerJoin("body as b", "b.id", "s.body_id")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select([
      "b.id as body_id",
      "b.name as body_name",
      "j.id as jurisdiction_id",
      "j.name as jurisdiction_name",
      "s.token",
      "s.confirmed_at",
    ])
    .where("s.email", "=", email.trim().toLowerCase())
    .where("s.confirmed_at", "is not", null)
    .orderBy("b.name")
    .execute();
  return rows.map((row) => ({
    body: { id: row.body_id, name: row.body_name },
    jurisdiction: { id: row.jurisdiction_id, name: row.jurisdiction_name },
    token: row.token,
    confirmedAt: row.confirmed_at!,
  }));
}
