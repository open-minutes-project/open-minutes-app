/**
 * Resetting an admin account's access (ADR 0024): every session and connected
 * app ends, and the credentials that outlive a session are listed for review.
 */
import type { CompiledQuery } from "kysely";

import { buildAuditEvent, type Actor } from "./audit.ts";
import type { Db } from "./index.ts";
import { buildRemovePushDevices } from "./push-devices.ts";

/** What a security event did, as an audit action. */
export type SecurityAction =
  | "security.passkey_add"
  | "security.passkey_remove"
  | "security.enroll"
  | "security.disable"
  | "security.recover"
  | "security.backup_codes"
  | "security.reset"
  | "mcp.connect"
  | "device.approve";

/** Whether it worked. */
export type SecurityOutcome = "succeeded" | "failed" | "refused";

/** One security event, for the admin's own page. */
export interface SecurityEvent {
  id: string;
  action: SecurityAction;
  outcome: SecurityOutcome;
  at: string;
}

const ACTIONS: readonly SecurityAction[] = [
  "security.passkey_add",
  "security.passkey_remove",
  "security.enroll",
  "security.disable",
  "security.recover",
  "security.backup_codes",
  "security.reset",
  "mcp.connect",
  "device.approve",
];

/**
 * Builds the record of a security event. Takes no factor values, codes or
 * tokens, only what happened.
 * @param db The database.
 * @param event Who, what, how it went and when.
 * @param event.actor The admin.
 * @param event.action What happened.
 * @param event.outcome How it went.
 * @param event.detail Anything else safe to keep, such as an app's ID.
 * @param event.now The time, ISO 8601.
 * @returns The statement.
 */
export function buildSecurityEvent(
  db: Db,
  event: {
    actor: Actor;
    action: SecurityAction;
    outcome: SecurityOutcome;
    detail?: Record<string, unknown>;
    now: string;
  },
): CompiledQuery {
  return buildAuditEvent(db, {
    actor: event.actor,
    action: event.action,
    targetId: event.actor.id,
    after: { outcome: event.outcome, ...event.detail },
    now: event.now,
  });
}

/**
 * Builds the statements that end an account's sessions, connected apps,
 * waiting approvals and unfinished worker sign-ins, and record it.
 * Transcription workers keep their own tokens, so an admin reviews those.
 * @param db The database.
 * @param actor The admin whose access is reset.
 * @param now The time, ISO 8601.
 * @returns The statements, to run in one batch.
 */
export function buildSecurityReset(
  db: Db,
  actor: Actor,
  now: string,
): CompiledQuery[] {
  return [
    db.deleteFrom("auth_session").where("user_id", "=", actor.id).compile(),
    buildRemovePushDevices(db, actor.id),
    db.deleteFrom("auth_device_code").where("user_id", "=", actor.id).compile(),
    db
      .deleteFrom("auth_oauth_refresh_token")
      .where("user_id", "=", actor.id)
      .compile(),
    db
      .deleteFrom("auth_oauth_consent")
      .where("user_id", "=", actor.id)
      .compile(),
    db
      .updateTable("mcp_plan")
      .set({ status: "cancelled", finished_at: now })
      .where("status", "in", ["pending", "approved"])
      .where((eb) =>
        eb.or([eb("user_id", "=", actor.id), eb("decided_by", "=", actor.id)]),
      )
      .compile(),
    buildSecurityEvent(db, {
      actor,
      action: "security.reset",
      outcome: "succeeded",
      now,
    }),
  ];
}

/**
 * An admin's latest security events, newest first.
 * @param db The database.
 * @param userId The admin.
 * @returns At most 20.
 */
export async function listSecurityEvents(
  db: Db,
  userId: string,
): Promise<SecurityEvent[]> {
  const rows = await db
    .selectFrom("audit_event")
    .select(["id", "action", "after", "at"])
    .where("actor_id", "=", userId)
    .where("action", "in", ACTIONS)
    .orderBy("at", "desc")
    .orderBy("id", "desc")
    .limit(20)
    .execute();
  return rows.map((row) => ({
    id: row.id,
    action: row.action as SecurityAction,
    outcome: (JSON.parse(row.after ?? "{}") as { outcome: SecurityOutcome })
      .outcome,
    at: row.at,
  }));
}
