/**
 * The apps an admin has connected to the admin MCP server (ADR 0019), read
 * from Better Auth's OAuth tables.
 */
import type { CompiledQuery } from "kysely";

import { buildAuditEvent, type Actor } from "./audit.ts";
import type { Db } from "./index.ts";

/** One connected app. */
export interface McpConnection {
  /** The consent's ID, which names the connection in URLs. */
  id: string;
  clientId: string;
  name: string | null;
  /** What the admin allowed, as scopes. */
  scopes: string[];
  connectedAt: string;
  /** When it last signed in or refreshed its access. */
  lastUsedAt: string;
}

/**
 * An admin's connected apps, newest first.
 * @param db The database.
 * @param userId The admin.
 * @returns The connections.
 */
export async function listMcpConnections(
  db: Db,
  userId: string,
): Promise<McpConnection[]> {
  const rows = await db
    .selectFrom("auth_oauth_consent as c")
    .innerJoin("auth_oauth_client as a", "a.client_id", "c.client_id")
    .select([
      "c.id",
      "c.client_id",
      "a.name",
      "c.scopes",
      "c.created_at",
      "c.updated_at",
    ])
    .select((eb) =>
      eb
        .selectFrom("auth_oauth_refresh_token as t")
        .select((t) => t.fn.max("t.created_at").as("at"))
        .whereRef("t.client_id", "=", "c.client_id")
        .whereRef("t.user_id", "=", "c.user_id")
        .as("refreshed_at"),
    )
    .where("c.user_id", "=", userId)
    .orderBy("c.created_at", "desc")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    clientId: row.client_id,
    name: row.name,
    scopes: JSON.parse(row.scopes) as string[],
    connectedAt: row.created_at,
    lastUsedAt: row.refreshed_at ?? row.updated_at,
  }));
}

/**
 * Builds the statements that disconnect an app: its approval and refresh
 * tokens go, and the MCP server refuses its current token at once.
 * @param db The database.
 * @param id The connection.
 * @param actor The admin, who can only disconnect their own apps.
 * @param now The time, ISO 8601.
 * @returns The statements; undefined when it isn't theirs or is gone.
 */
export async function buildDisconnectMcp(
  db: Db,
  id: string,
  actor: Actor,
  now: string,
): Promise<CompiledQuery[] | undefined> {
  const consent = await db
    .selectFrom("auth_oauth_consent")
    .select("client_id")
    .where("id", "=", id)
    .where("user_id", "=", actor.id)
    .executeTakeFirst();
  if (!consent) return undefined;
  return [
    db
      .deleteFrom("auth_oauth_refresh_token")
      .where("client_id", "=", consent.client_id)
      .where("user_id", "=", actor.id)
      .compile(),
    db.deleteFrom("auth_oauth_consent").where("id", "=", id).compile(),
    // Changes it was waiting to make go too.
    db
      .updateTable("mcp_plan")
      .set({ status: "cancelled", finished_at: now })
      .where("client_id", "=", consent.client_id)
      .where("user_id", "=", actor.id)
      .where("status", "in", ["pending", "approved"])
      .compile(),
    buildAuditEvent(db, {
      action: "mcp.disconnect",
      targetId: actor.id,
      actor,
      before: { clientId: consent.client_id },
      now,
    }),
  ];
}
