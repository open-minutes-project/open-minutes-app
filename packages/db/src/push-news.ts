/**
 * Who should hear about what: turns new records into one notification per
 * device, between 8 a.m. and 9 p.m. in the public body's time zone and at most
 * five a day.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import { getMeta } from "./index.ts";
import { localDate } from "./local-dates.ts";
import { collectNotices, setMeta, type BodyNotice } from "./notices.ts";
import {
  chunks,
  hasRoom,
  holdPushNews,
  pushWindowEnd,
  releasePushNews,
} from "./push-limits.ts";

/** News older than this is dropped, such as after an outage or a pause. */
const NEWS_LIMIT_MS = 24 * 60 * 60_000;
/** The same for news that waited for the next day. */
const HELD_LIMIT_MS = 48 * 60 * 60_000;

/** What one device should hear about. */
export interface PushNews {
  deviceId: string;
  notices: BodyNotice[];
  /** When it's too late in the day to deliver, ISO 8601. */
  expiresAt: string;
}

/** A device that favors a body with news. */
interface Recipient {
  id: string;
  bodyId: string;
  sentDay: string;
  sentCount: number;
}

/** News for some devices from one time zone since one moment. */
interface Found {
  timeZone: string;
  after: string;
  notices: BodyNotice[];
  recipients: Recipient[];
}

/**
 * The later of a moment and some time ago.
 * @param at ISO 8601.
 * @param now The time.
 * @param limitMs How long ago, at most.
 * @returns ISO 8601.
 */
function noEarlier(at: string, now: Date, limitMs: number): string {
  const oldest = new Date(now.getTime() - limitMs).toISOString();
  return at > oldest ? at : oldest;
}

/**
 * The devices whose owners favor any of these bodies.
 * @param db The database.
 * @param bodyIds The bodies.
 * @returns One row per device and body.
 */
async function recipientsOf(db: Db, bodyIds: string[]): Promise<Recipient[]> {
  const found = await Promise.all(
    chunks(bodyIds).map((ids) =>
      db
        .selectFrom("push_device as d")
        .innerJoin("favorite_body as f", "f.user_id", "d.user_id")
        .select([
          "d.id",
          "f.body_id as bodyId",
          "d.sent_day as sentDay",
          "d.sent_count as sentCount",
        ])
        .where("f.body_id", "in", ids)
        .execute(),
    ),
  );
  return found.flat();
}

/**
 * Finds a time zone's news since a moment, and who it's for.
 * @param db The database.
 * @param timeZone The bodies' time zone.
 * @param after News since then, ISO 8601.
 * @param now The time.
 * @returns The news and every device that favors its bodies.
 */
async function findNews(
  db: Db,
  timeZone: string,
  after: string,
  now: Date,
): Promise<Found> {
  const at = now.toISOString();
  const window = { after, through: at, now: at };
  const notices = await collectNotices(db, window, { timeZone });
  const bodyIds = notices.map((n) => n.body.id);
  const recipients = await recipientsOf(db, bodyIds);
  return { timeZone, after, notices, recipients };
}

/**
 * Finds the news of one time zone: what's new since the last look, and, for
 * devices whose news waited, everything since it began to.
 * @param db The database.
 * @param timeZone The IANA time zone, where it's daytime.
 * @param now The time.
 * @returns The news, each device in only one entry.
 */
async function newsIn(db: Db, timeZone: string, now: Date): Promise<Found[]> {
  const key = `push_through:${timeZone}`;
  const last = await getMeta(db, key);
  // Move the watermark first: a crash then skips news instead of repeating it.
  await setMeta(db, key, now.toISOString());
  const held = await db
    .selectFrom("push_held as h")
    .innerJoin("push_device as d", "d.id", "h.device_id")
    .select(["d.id", "h.since", "d.sent_day as sentDay"])
    .select("d.sent_count as sentCount")
    .where("h.time_zone", "=", timeZone)
    .execute();
  const heldIds = new Set(held.map((row) => row.id));
  const today = localDate(now.toISOString(), timeZone);
  const ready = held.filter((row) => hasRoom(row, today));
  await releasePushNews(
    db,
    timeZone,
    ready.map((row) => row.id),
  );
  const found: Found[] = [];
  if (last) {
    const after = noEarlier(last, now, NEWS_LIMIT_MS);
    const news = await findNews(db, timeZone, after, now);
    const others = news.recipients.filter((r) => !heldIds.has(r.id));
    found.push({ ...news, recipients: others });
  }
  for (const [since, rows] of Map.groupBy(ready, (row) => row.since)) {
    const ids = new Set(rows.map((row) => row.id));
    const after = noEarlier(since, now, HELD_LIMIT_MS);
    // oxlint-disable-next-line no-await-in-loop -- a few moments at most
    const news = await findNews(db, timeZone, after, now);
    const theirs = news.recipients.filter((r) => ids.has(r.id));
    found.push({ ...news, recipients: theirs });
  }
  return found;
}

/**
 * Counts one notification for each device.
 * @param db The database.
 * @param days Each device's local date.
 * @returns Nothing.
 */
async function countSends(db: Db, days: Map<string, string>): Promise<void> {
  const byDay = Map.groupBy(days.entries(), ([, day]) => day);
  for (const [day, entries] of byDay) {
    for (const ids of chunks(entries.map(([id]) => id))) {
      // oxlint-disable-next-line no-await-in-loop -- a few statements at most
      await db
        .updateTable("push_device")
        .set({
          sent_count: sql<number>`CASE WHEN sent_day = ${day} THEN sent_count + 1 ELSE 1 END`,
          sent_day: day,
        })
        .where("id", "in", ids)
        .execute();
    }
  }
}

/** The notifications being put together, and each one's local date. */
interface Draft {
  news: Map<string, PushNews>;
  days: Map<string, string>;
}

/**
 * Adds one time zone's news to what each device hears, or makes it wait.
 * @param db The database.
 * @param draft What's put together so far.
 * @param found The news.
 * @param local The time zone's date, and when its hours end.
 * @param local.today `YYYY-MM-DD`.
 * @param local.expiresAt ISO 8601.
 * @returns Nothing.
 */
async function addNews(
  db: Db,
  draft: Draft,
  found: Found,
  { today, expiresAt }: { today: string; expiresAt: string },
): Promise<void> {
  const devices = Map.groupBy(found.recipients, (r) => r.id);
  for (const [deviceId, rows] of devices) {
    const { sentDay } = rows[0]!;
    if (!hasRoom(rows[0]!, today)) {
      const since = found.after;
      const held = { device_id: deviceId, time_zone: found.timeZone, since };
      // oxlint-disable-next-line no-await-in-loop -- rare: past the day's limit
      await holdPushNews(db, held);
      continue;
    }
    const bodies = new Set(rows.map((r) => r.bodyId));
    const notices = found.notices.filter((n) => bodies.has(n.body.id));
    const other = draft.news.get(deviceId);
    draft.news.set(deviceId, {
      deviceId,
      notices: [...(other?.notices ?? []), ...notices],
      expiresAt:
        other && other.expiresAt < expiresAt ? other.expiresAt : expiresAt,
    });
    // Two of a device's time zones can have different dates; count the later.
    const dates = [sentDay, today, draft.days.get(deviceId) ?? ""];
    draft.days.set(deviceId, dates.toSorted().at(-1)!);
  }
}

/**
 * Takes the news that's due now, once: a second call finds only what came
 * later. Call it every hour.
 * @param db The database.
 * @param now The time.
 * @returns One entry for each device with news.
 */
export async function takePushNews(db: Db, now: Date): Promise<PushNews[]> {
  const zones = await db
    .selectFrom("jurisdiction")
    .select("time_zone")
    .distinct()
    .execute();
  const draft: Draft = { news: new Map(), days: new Map() };
  for (const { time_zone: timeZone } of zones) {
    const expiresAt = pushWindowEnd(timeZone, now);
    if (!expiresAt) continue;
    const today = localDate(now.toISOString(), timeZone);
    // oxlint-disable-next-line no-await-in-loop -- one time zone at a time keeps memory flat
    for (const found of await newsIn(db, timeZone, now)) {
      // oxlint-disable-next-line no-await-in-loop -- as above
      await addNews(db, draft, found, { today, expiresAt });
    }
  }
  await countSends(db, draft.days);
  return [...draft.news.values()];
}
