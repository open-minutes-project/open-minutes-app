/**
 * When a device may get a notification: in the daytime, a few times a day.
 * News past the day's limit waits, and only since when is stored.
 */
import type { Db } from "./index.ts";
import { localDate, zonedDateTimeToUtc } from "./local-dates.ts";

/** Local hours when notifications may arrive: from the first, before the second. */
export const PUSH_HOURS = { from: 8, until: 21 } as const;

/** Most notifications a device gets in a day. */
export const maxPushesPerDay = 5;

/** Values per `IN` list, under D1's limit of 100 parameters. */
const CHUNK = 90;

/**
 * Splits a list for `IN` clauses.
 * @param items The list.
 * @returns Parts short enough for one statement.
 */
export function chunks<T>(items: readonly T[]): T[][] {
  const parts: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) {
    parts.push(items.slice(i, i + CHUNK));
  }
  return parts;
}

/**
 * Whether a place's time zone can be used, so one bad row stops no one else's
 * notifications.
 * @param timeZone The stored time zone.
 * @returns True for an IANA time zone.
 */
function isTimeZone(timeZone: string): boolean {
  try {
    return Boolean(new Intl.DateTimeFormat("en", { timeZone }));
  } catch {
    return false;
  }
}

/**
 * When today's notifications have to stop in a time zone.
 * @param timeZone The IANA time zone.
 * @param now The time.
 * @returns ISO 8601; null outside the hours when they may arrive, or for a
 *   time zone that doesn't exist.
 */
export function pushWindowEnd(timeZone: string, now: Date): string | null {
  if (!isTimeZone(timeZone)) return null;
  const today = localDate(now.toISOString(), timeZone);
  const hour = (h: number) =>
    zonedDateTimeToUtc(today, `${String(h).padStart(2, "0")}:00`, timeZone);
  const at = now.toISOString();
  const end = hour(PUSH_HOURS.until);
  return at >= hour(PUSH_HOURS.from) && at < end ? end : null;
}

/**
 * Whether a device can get another notification on a date.
 * @param device Its latest date with one, and how many it had.
 * @param today The local date.
 * @returns True under the day's limit.
 */
export function hasRoom(
  device: { sentDay: string; sentCount: number },
  today: string,
): boolean {
  return device.sentDay < today || device.sentCount < maxPushesPerDay;
}

/**
 * Lets go of a time zone's news that waited, now that it can be sent.
 * @param db The database.
 * @param timeZone The IANA time zone.
 * @param deviceIds The devices it waited for.
 * @returns Nothing.
 */
export async function releasePushNews(
  db: Db,
  timeZone: string,
  deviceIds: string[],
): Promise<void> {
  await Promise.all(
    chunks(deviceIds).map((ids) =>
      db
        .deleteFrom("push_held")
        .where("time_zone", "=", timeZone)
        .where("device_id", "in", ids)
        .execute(),
    ),
  );
}

/**
 * Notes since when a device's news waits, unless some already does.
 * @param db The database.
 * @param held The device, time zone and moment.
 * @returns Nothing.
 */
export async function holdPushNews(
  db: Db,
  held: { device_id: string; time_zone: string; since: string },
): Promise<void> {
  await db
    .insertInto("push_held")
    .values(held)
    .onConflict((oc) => oc.doNothing())
    .execute();
}
