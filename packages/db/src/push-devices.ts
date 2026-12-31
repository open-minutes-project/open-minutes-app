/**
 * Devices that get browser notifications about their owner's favorites. Only
 * the owner may see them, by date. An endpoint reaches one person's browser,
 * so it never goes in a log, an error, an export or a page.
 */
import { sql, type CompiledQuery } from "kysely";

import type { Db } from "./index.ts";

/** Most devices an account can have. */
export const maxPushDevices = 20;

/** The `app_meta` key of the public key that browsers subscribe with. */
export const PUSH_PUBLIC_KEY = "push_public_key";

/** What a browser gives a site that may notify it. */
export interface PushSubscriptionKeys {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * The push services of the browsers' makers: Google (also Brave, Opera and
 * Samsung), Mozilla, Apple and Microsoft. A leading dot allows any subdomain.
 */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  ".push.services.mozilla.com",
  ".push.apple.com",
  ".notify.windows.com",
];

/**
 * Whether an address belongs to a browser maker's push service, so nobody can
 * make the site call another one.
 * @param endpoint The address a browser gave.
 * @returns True for an `https` address on a known service.
 */
export function isPushEndpoint(endpoint: string): boolean {
  if (endpoint.length > 2048 || !URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  return (
    url.protocol === "https:" &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    PUSH_HOSTS.some((host) =>
      host.startsWith(".")
        ? url.hostname.endsWith(host)
        : url.hostname === host,
    )
  );
}

/**
 * Turns notifications on for a device. A browser has one address per site, so
 * this also takes it over from any account that used it before.
 * @param db The database.
 * @param userId The account.
 * @param keys What the browser gave.
 * @param now The time.
 * @returns The device's ID, or null when the account has no room for it.
 */
export async function addPushDevice(
  db: Db,
  userId: string,
  keys: PushSubscriptionKeys,
  now: Date,
): Promise<string | null> {
  await db
    .deleteFrom("push_device")
    .where("endpoint", "=", keys.endpoint)
    .execute();
  const id = crypto.randomUUID();
  // Counted in the same statement, so two requests can't pass the limit.
  await sql`
    INSERT INTO push_device (id, user_id, endpoint, p256dh, auth, added_on)
    SELECT ${id}, ${userId}, ${keys.endpoint}, ${keys.p256dh}, ${keys.auth},
      ${now.toISOString().slice(0, 10)}
    WHERE (SELECT count(*) FROM push_device WHERE user_id = ${userId}) < ${maxPushDevices}
  `.execute(db);
  const row = await db
    .selectFrom("push_device")
    .select("id")
    .where("id", "=", id)
    .executeTakeFirst();
  return row?.id ?? null;
}

/**
 * An account's devices, without their addresses.
 * @param db The database.
 * @param userId The account.
 * @returns Each device's ID and date, newest first.
 */
export async function listPushDevices(
  db: Db,
  userId: string,
): Promise<{ id: string; addedOn: string }[]> {
  return await db
    .selectFrom("push_device")
    .select(["id", "added_on as addedOn"])
    .where("user_id", "=", userId)
    .orderBy("added_on", "desc")
    .orderBy("id")
    .execute();
}

/**
 * Turns notifications off for one device, forgetting its address.
 * @param db The database.
 * @param id The device.
 * @param userId Only if it's this account's. Left out when the device itself
 *   asks, by the ID in its cookie, or its push service says it's gone.
 * @returns Nothing.
 */
export async function removePushDevice(
  db: Db,
  id: string,
  userId?: string,
): Promise<void> {
  await db
    .deleteFrom("push_device")
    .where("id", "=", id)
    .$if(userId !== undefined, (q) => q.where("user_id", "=", userId!))
    .execute();
}

/**
 * Builds the statement that turns notifications off on all of an account's
 * devices.
 * @param db The database.
 * @param userId The account.
 * @returns The statement.
 */
export function buildRemovePushDevices(db: Db, userId: string): CompiledQuery {
  return db.deleteFrom("push_device").where("user_id", "=", userId).compile();
}

/**
 * Where to send a device's messages. Never log what this returns.
 * @param db The database.
 * @param id The device.
 * @returns Its address and keys, or undefined once it's turned off.
 */
export async function pushDeviceKeys(
  db: Db,
  id: string,
): Promise<PushSubscriptionKeys | undefined> {
  return await db
    .selectFrom("push_device")
    .select(["endpoint", "p256dh", "auth"])
    .where("id", "=", id)
    .executeTakeFirst();
}

/**
 * Publishes the key that browsers subscribe with. A subscription works only
 * with the key it was made with, so a new key forgets every device.
 * @param db The database.
 * @param publicKey The key, base64url.
 * @returns Nothing.
 */
export async function publishPushKey(db: Db, publicKey: string): Promise<void> {
  const current = await db
    .selectFrom("app_meta")
    .select("value")
    .where("key", "=", PUSH_PUBLIC_KEY)
    .executeTakeFirst();
  if (current?.value === publicKey) return;
  await db.deleteFrom("push_device").execute();
  await db
    .insertInto("app_meta")
    .values({ key: PUSH_PUBLIC_KEY, value: publicKey })
    .onConflict((oc) => oc.column("key").doUpdateSet({ value: publicKey }))
    .execute();
}

/** How many notifications push services took and refused. */
export interface PushTotals {
  sent: number;
  failed: number;
}

/**
 * Adds to a day's totals, which name no one.
 * @param db The database.
 * @param totals How many more.
 * @param now The time.
 * @returns Nothing.
 */
export async function addPushTotals(
  db: Db,
  totals: PushTotals,
  now: Date,
): Promise<void> {
  if (totals.sent + totals.failed === 0) return;
  await db
    .insertInto("push_total")
    .values({ day: now.toISOString().slice(0, 10), ...totals })
    .onConflict((oc) =>
      oc.column("day").doUpdateSet({
        sent: sql<number>`push_total.sent + excluded.sent`,
        failed: sql<number>`push_total.failed + excluded.failed`,
      }),
    )
    .execute();
}

/**
 * The last 30 days' totals, for the admin Schedule page.
 * @param db The database.
 * @param now The time.
 * @returns How many were sent and failed.
 */
export async function recentPushTotals(db: Db, now: Date): Promise<PushTotals> {
  const from = new Date(now.getTime() - 30 * 24 * 60 * 60_000);
  const row = await db
    .selectFrom("push_total")
    .select((eb) => [
      eb.fn.sum<number | null>("sent").as("sent"),
      eb.fn.sum<number | null>("failed").as("failed"),
    ])
    .where("day", ">", from.toISOString().slice(0, 10))
    .executeTakeFirst();
  return { sent: Number(row?.sent ?? 0), failed: Number(row?.failed ?? 0) };
}
