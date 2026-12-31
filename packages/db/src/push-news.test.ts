import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  addAccount,
  BODY,
  openAccounts,
  type Accounts,
} from "./accounts.fixture.ts";
import {
  addFavorite,
  addPushDevice,
  buildSuspend,
  isPushEndpoint,
  listPushDevices,
  maxPushDevices,
  maxPushesPerDay,
  publishPushKey,
  pushWindowEnd,
  removePushDevice,
  takePushNews,
} from "./index.ts";
import type { ArtifactType } from "./schema.ts";
import { newTypeId } from "./typeid.ts";

/** 10:30 a.m. in Portland. */
const MORNING = new Date("2027-01-04T18:30:00.000Z");
const HOUR = 60 * 60_000;
const later = (hours: number, from = MORNING) =>
  new Date(from.getTime() + hours * HOUR);

let world: Accounts;
let otherBody = "";

beforeAll(async () => {
  world = await openAccounts();
  await addAccount(world, "ana");
  await addAccount(world, "ben");
  const row = await world.db
    .selectFrom("body as b")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select("b.id")
    .where("b.id", "<>", BODY)
    .where("j.time_zone", "=", "America/Los_Angeles")
    .executeTakeFirstOrThrow();
  otherBody = row.id;
  await addFavorite(world.db, "ana", BODY);
  await addFavorite(world.db, "ana", otherBody);
  await addFavorite(world.db, "ben", otherBody);
});

beforeEach(async () => {
  const { db } = world;
  await db.deleteFrom("push_device").execute();
  // Old, so no test hears about another's records.
  const created_at = "2020-01-01T00:00:00.000Z";
  await db.updateTable("meeting").set({ created_at }).execute();
  await db.updateTable("artifact").set({ created_at }).execute();
  await db.deleteFrom("app_meta").where("key", "like", "push_%").execute();
});

afterAll(async () => {
  await world.testDb.dispose();
});

const add = async (user: string, name = user) => {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${name}`;
  const keys = { endpoint, p256dh: "p", auth: "a" };
  return (await addPushDevice(world.db, user, keys, MORNING)) ?? "";
};

/**
 * Adds a meeting, and maybe a record for it, found at some time.
 * @param foundAt When the site found it.
 * @param options What it is.
 * @param options.bodies The bodies that meet.
 * @param options.startAt When they meet.
 * @param options.record The record that's found; the meeting is then older.
 * @returns The meeting's ID.
 */
async function find(
  foundAt: Date,
  options: { bodies?: string[]; startAt?: string; record?: ArtifactType } = {},
): Promise<string> {
  const { db } = world;
  const { bodies = [BODY], startAt = "2027-02-01T02:00:00.000Z" } = options;
  const id = newTypeId("meeting");
  const at = foundAt.toISOString();
  await db
    .insertInto("meeting")
    .values({
      id,
      title: "Regular Meeting",
      start_at: startAt,
      time_zone: "America/Los_Angeles",
      created_at: options.record ? "2020-01-01T00:00:00.000Z" : at,
    })
    .execute();
  await db
    .insertInto("meeting_body")
    .values(
      bodies.map((body_id, position) => ({
        meeting_id: id,
        body_id,
        position,
      })),
    )
    .execute();
  if (options.record) {
    await db
      .insertInto("artifact")
      .values({
        id: newTypeId("artifact"),
        meeting_id: id,
        type: options.record,
        title: "Record",
        created_at: at,
      })
      .execute();
  }
  return id;
}

const take = async (now: Date) => await takePushNews(world.db, now);

test("each device hears once about its owner's favorites, all together", async () => {
  const ana = await add("ana");
  const phone = await add("ana", "phone");
  const ben = await add("ben");
  // The first look only sets the watermark.
  await find(MORNING);
  expect(await take(MORNING)).toEqual([]);

  const next = later(1);
  await find(later(0.5));
  await find(later(0.5), { bodies: [otherBody], record: "agenda" });
  // Not something notifications cover.
  await find(later(0.5), { bodies: [otherBody], record: "video" });
  const news = await take(next);
  expect(news.map((n) => n.deviceId).toSorted()).toEqual(
    [ana, phone, ben].toSorted(),
  );
  const [hers, his] = [ana, ben].map((id) =>
    news.find((n) => n.deviceId === id),
  );
  expect(hers?.notices.map((n) => n.body.id).toSorted()).toEqual(
    [BODY, otherBody].toSorted(),
  );
  expect(his?.notices.map((n) => n.body.id)).toEqual([otherBody]);
  expect(his?.notices[0]?.documents.map((d) => d.type)).toEqual(["agenda"]);
  // 9 p.m. in Portland.
  expect(his?.expiresAt).toBe("2027-01-05T05:00:00.000Z");
  expect(await take(next)).toEqual([]);
});

test("minutes found weeks later are news, but old records aren't", async () => {
  await add("ana");
  await take(MORNING);
  await find(later(0.5), {
    record: "minutes",
    startAt: "2026-11-01T02:00:00.000Z",
  });
  await find(later(0.5), {
    record: "agenda",
    startAt: "2026-08-01T02:00:00.000Z",
  });
  const [news] = await take(later(1));
  expect(news?.notices.flatMap((n) => n.documents.map((d) => d.type))).toEqual([
    "minutes",
  ]);
});

test("what's found overnight waits until morning", async () => {
  await add("ana");
  const evening = new Date("2027-01-05T04:30:00.000Z");
  await take(evening);
  await find(new Date("2027-01-05T10:00:00.000Z"));
  expect(await take(new Date("2027-01-05T15:30:00.000Z"))).toEqual([]);
  expect(await take(new Date("2027-01-05T16:30:00.000Z"))).toHaveLength(1);
});

test("after a day's limit, news waits for the next day's first", async () => {
  const id = await add("ana");
  await take(MORNING);
  for (let i = 1; i <= maxPushesPerDay; i++) {
    // oxlint-disable-next-line no-await-in-loop -- one after another on purpose
    await find(later(i - 0.5));
    // oxlint-disable-next-line no-await-in-loop -- as above
    expect(await take(later(i))).toHaveLength(1);
  }
  const waiting = [await find(later(5.5)), await find(later(6.5))];
  expect(await take(later(6))).toEqual([]);
  expect(await take(later(7))).toEqual([]);
  const held = await world.db.selectFrom("push_held").selectAll().execute();
  expect(held).toEqual([
    {
      device_id: id,
      time_zone: "America/Los_Angeles",
      since: later(5).toISOString(),
    },
  ]);

  const tomorrow = later(22);
  waiting.push(await find(later(20)));
  const [news, ...rest] = await take(tomorrow);
  expect(rest).toEqual([]);
  expect(
    news?.notices.flatMap((n) => n.meetings.map((m) => m.id)).toSorted(),
  ).toEqual(waiting.toSorted());
  expect(await world.db.selectFrom("push_held").selectAll().execute()).toEqual(
    [],
  );
  expect(await take(later(23))).toEqual([]);
});

test("the hours follow the local clock when it changes", () => {
  const zone = "America/Los_Angeles";
  const end = (at: string) => pushWindowEnd(zone, new Date(at));
  // Clocks go forward on March 14, 2027.
  expect(end("2027-03-13T15:59:00.000Z")).toBeNull();
  expect(end("2027-03-13T16:00:00.000Z")).toBe("2027-03-14T05:00:00.000Z");
  expect(end("2027-03-14T14:59:00.000Z")).toBeNull();
  expect(end("2027-03-14T15:00:00.000Z")).toBe("2027-03-15T04:00:00.000Z");
  expect(end("2027-03-15T04:00:00.000Z")).toBeNull();
});

test("every place has a real time zone", async () => {
  const rows = await world.db
    .selectFrom("jurisdiction")
    .select("time_zone")
    .distinct()
    .execute();
  const known = new Set(["UTC", ...Intl.supportedValuesOf("timeZone")]);
  expect(rows.filter((row) => !known.has(row.time_zone))).toEqual([]);
  expect(pushWindowEnd("The city's agency", MORNING)).toBeNull();
});

test("only browser makers' push services are accepted", () => {
  for (const good of [
    "https://fcm.googleapis.com/fcm/send/x",
    "https://updates.push.services.mozilla.com/wpush/v2/x",
    "https://web.push.apple.com/x",
    "https://wns2-by3p.notify.windows.com/w/?token=x",
  ]) {
    expect(isPushEndpoint(good)).toBe(true);
  }
  for (const bad of [
    "http://fcm.googleapis.com/x",
    "https://fcm.googleapis.com:8443/x",
    "https://user@fcm.googleapis.com/x",
    "https://evilpush.apple.com/x",
    "https://push.apple.com.example.org/x",
    "https://example.org/x",
    "nonsense",
  ]) {
    expect(isPushEndpoint(bad)).toBe(false);
  }
});

test("a browser belongs to whoever turned it on last", async () => {
  await add("ana", "shared");
  const id = await add("ben", "shared");
  expect(await listPushDevices(world.db, "ana")).toEqual([]);
  expect(await listPushDevices(world.db, "ben")).toEqual([
    { id, addedOn: "2027-01-04" },
  ]);
  // Only the owner can remove it by ID.
  await removePushDevice(world.db, id, "ana");
  expect(await listPushDevices(world.db, "ben")).toHaveLength(1);
});

test("an account has a limited number of devices", async () => {
  for (let i = 0; i < maxPushDevices; i++) {
    // oxlint-disable-next-line no-await-in-loop -- one after another on purpose
    expect(await add("ana", `n${i}`)).not.toBe("");
  }
  expect(await add("ana", "extra")).toBe("");
});

test("suspending an account or changing the key forgets its devices", async () => {
  await add("ana");
  await add("ben");
  const admin = { id: "ben", role: "admin" };
  const at = MORNING.toISOString();
  await world.run(buildSuspend(world.db, "ana", "Spam", admin, at));
  expect(await listPushDevices(world.db, "ana")).toEqual([]);

  await publishPushKey(world.db, "one");
  await add("ben");
  await publishPushKey(world.db, "one");
  expect(await listPushDevices(world.db, "ben")).toHaveLength(1);
  await publishPushKey(world.db, "two");
  expect(await listPushDevices(world.db, "ben")).toEqual([]);
});
