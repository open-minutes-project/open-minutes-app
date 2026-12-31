/** Accounts with everything an account can have, for the deletion tests. */
import type { CompiledQuery } from "kysely";

import {
  buildAccountDeletion,
  createProposal,
  newTypeId,
  type Db,
  type ProposalKind,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

export const NOW = "2026-12-30T12:00:00.000Z";
export const MEETING = "meeting_01m9pc0000000000000000000a";

/** A public body from the migrations. */
export const BODY = "body_01m9nvzyrnf25txmtaj79548ze";

/** A database with a meeting, and ways to change accounts in it. */
export interface Accounts {
  testDb: TestDatabase;
  db: Db;
  /** Runs statements as one batch, as the web app does. */
  run: (statements: readonly CompiledQuery[]) => Promise<void>;
  /** Deletes an account. */
  remove: (id: string, stopEmails?: boolean) => Promise<void>;
}

/**
 * Starts the database.
 * @returns It, with one meeting.
 */
export async function openAccounts(): Promise<Accounts> {
  const testDb = await createTestDatabase();
  const { d1, db } = testDb;
  await db
    .insertInto("meeting")
    .values({
      id: MEETING,
      title: "Regular Meeting",
      start_at: "2027-01-05T02:00:00Z",
      time_zone: "America/Los_Angeles",
      location: "City Hall",
    })
    .execute();
  // The directory is loaded by a script, not a migration.
  await d1
    .prepare(
      "INSERT INTO jurisdiction_directory (census_id, name, kind, state, active, words, release) VALUES ('186236', 'Test City', 'city', 'or', 1, 'test city', 1)",
    )
    .run();
  const run = async (statements: readonly CompiledQuery[]) => {
    await d1.batch(
      statements.map((s) =>
        d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
      ),
    );
  };
  return {
    testDb,
    db,
    run,
    remove: async (id, stopEmails = false) => {
      const email = `${id}@example.org`;
      await run(
        buildAccountDeletion(db, { userId: id, email, stopEmails, now: NOW }),
      );
    },
  };
}

/**
 * Builds an account's password, unused sign-in link and email updates.
 * @param db The database.
 * @param id The account.
 * @returns The statements.
 */
function signInsAndUpdates(db: Db, id: string): CompiledQuery[] {
  const email = `${id}@example.org`;
  const dates = { created_at: NOW, updated_at: NOW };
  const secret = `secret-${id}`;
  return [
    db
      .insertInto("auth_account")
      .values({
        ...dates,
        id: `account-${id}`,
        account_id: id,
        provider_id: "credential",
        user_id: id,
        password: secret,
      })
      .compile(),
    db
      .insertInto("auth_verification")
      .values({
        ...dates,
        id: `link-${id}-${crypto.randomUUID()}`,
        identifier: secret,
        value: JSON.stringify({ type: "magic-link", email }),
        expires_at: "2026-12-30T12:15:00.000Z",
      })
      .compile(),
    db
      .insertInto("email_subscription")
      .values({
        id: newTypeId("email_subscription"),
        email,
        body_id: BODY,
        token: secret,
        created_at: NOW,
        confirmed_at: NOW,
      })
      .onConflict((oc) => oc.doNothing())
      .compile(),
  ];
}

/**
 * Adds an account with a session, passkey, recovery code, unused sign-in
 * link and email updates. Every secret starts with "secret-".
 * @param world The database.
 * @param id Its ID, also its name and in its address.
 * @param role Its role.
 * @returns Nothing.
 */
export async function addAccount(
  world: Accounts,
  id: string,
  role = "reader",
): Promise<void> {
  const { db } = world;
  const email = `${id}@example.org`;
  const dates = { created_at: NOW, updated_at: NOW };
  const secret = `secret-${id}`;
  await world.run([
    db
      .insertInto("auth_user")
      .values({ id, name: id, email, role, ...dates })
      .compile(),
    db
      .insertInto("auth_session")
      .values({
        ...dates,
        id: `session-${id}`,
        token: secret,
        expires_at: "2027-01-06T12:00:00.000Z",
        user_id: id,
      })
      .compile(),
    db
      .insertInto("auth_passkey")
      .values({
        id: `passkey-${id}`,
        name: "My laptop",
        public_key: secret,
        user_id: id,
        credential_id: secret,
        counter: 0,
        device_type: "singleDevice",
        backed_up: 0,
        created_at: NOW,
      })
      .compile(),
    db
      .insertInto("auth_recovery_code")
      .values({ user_id: id, code_hash: secret, created_at: NOW })
      .compile(),
    ...signInsAndUpdates(db, id),
  ]);
}

/**
 * Sends something for review about the meeting.
 * @param world The database.
 * @param userId Who.
 * @param kind What kind.
 * @param words What they suggest, and why.
 * @param words.changes The change.
 * @param words.reason Why.
 * @returns The proposal's ID.
 */
export async function propose(
  world: Accounts,
  userId: string,
  kind: ProposalKind,
  words: { changes: Record<string, unknown>; reason: string },
): Promise<string> {
  return await createProposal(world.db, {
    kind,
    targetId: MEETING,
    ...words,
    base: { location: "City Hall" },
    evidenceUrl: "https://example.org/notice",
    proposedBy: userId,
    now: NOW,
  });
}
