import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  addAccount,
  MEETING,
  NOW,
  openAccounts,
  type Accounts,
} from "./accounts.fixture.ts";
import {
  canBeSaved,
  exportAccount,
  listSaved,
  maxSaved,
  removeAllSavedIn,
  removeSaved,
  savedInMeeting,
  savedPageSize,
  saveItem,
  saveTranscript,
  type SavedItem,
} from "./index.ts";

const later = "meeting_01m9pc0000000000000000000b";
const gone = "meeting_01m9pc0000000000000000000c";
const transcript = "artifact_01m9pc0000000000000000000a";
const whole: SavedItem = { meetingId: MEETING, moment: null };

/**
 * A moment in the meeting's transcript.
 * @param start When, in ms.
 * @returns The item.
 */
const at = (start: number): SavedItem => ({
  meetingId: MEETING,
  moment: { artifactId: transcript, start },
});

let world: Accounts;

beforeAll(async () => {
  world = await openAccounts();
  const { db } = world;
  await db
    .insertInto("meeting")
    .values({
      id: later,
      title: "Work Session",
      start_at: "2027-02-05T02:00:00Z",
      time_zone: "America/Los_Angeles",
    })
    .execute();
  await db
    .insertInto("artifact")
    .values({
      id: transcript,
      meeting_id: MEETING,
      type: "transcript",
      origin: "machine",
    })
    .execute();
  const versionId = "artifact_version_01m9pc0000000000000000000a";
  await db
    .insertInto("artifact_version")
    .values({
      id: versionId,
      artifact_id: transcript,
      source_url: "https://example.org/captions.vtt",
      retrieved_at: NOW,
    })
    .execute();
  await saveTranscript(db, {
    artifactId: transcript,
    versionId,
    segments: [{ start: 0, text: "Good evening." }],
  });
});

afterAll(async () => {
  await world.testDb.dispose();
});

beforeEach(async () => {
  await world.db.deleteFrom("auth_user").execute();
  await addAccount(world, "ann");
  await addAccount(world, "ben");
});

test("saving twice keeps one, and each account has its own", async () => {
  const { db } = world;
  for (const item of [whole, whole, at(0), at(0), at(60_000)]) {
    // oxlint-disable-next-line no-await-in-loop -- in this order
    expect(await saveItem(db, "ann", item)).toBe(true);
  }
  // A moment at the very start isn't the meeting itself.
  expect(await savedInMeeting(db, "ann", MEETING)).toEqual({
    meeting: true,
    moments: [at(0).moment, at(60_000).moment],
  });
  expect(await savedInMeeting(db, "ben", MEETING)).toEqual({
    meeting: false,
    moments: [],
  });
  await removeSaved(db, "ben", whole);
  await removeSaved(db, "ann", at(0));
  expect(await savedInMeeting(db, "ann", MEETING)).toEqual({
    meeting: true,
    moments: [at(60_000).moment],
  });
});

test("only a meeting, or a transcript of its own, can be saved", async () => {
  const { db } = world;
  expect(await canBeSaved(db, whole)).toBe(true);
  expect(await canBeSaved(db, at(0))).toBe(true);
  expect(await canBeSaved(db, { meetingId: gone, moment: null })).toBe(false);
  expect(await canBeSaved(db, { meetingId: later, moment: at(0).moment })).toBe(
    false,
  );
});

test("the list goes by meeting, latest first, then by time", async () => {
  const { db } = world;
  const items: SavedItem[] = [
    { meetingId: gone, moment: { artifactId: transcript, start: 5 } },
    at(60_000),
    at(5000),
    whole,
    { meetingId: later, moment: null },
  ];
  await Promise.all(items.map((item) => saveItem(db, "ann", item)));
  const { total, groups } = await listSaved(db, "ann");
  expect(total).toBe(5);
  expect(groups).toMatchObject([
    { meetingId: later, whole: true, moments: [] },
    {
      meetingId: MEETING,
      meeting: { displayTitle: "Regular Meeting", body: null },
      whole: true,
      moments: [{ start: 5000 }, { start: 60_000 }],
    },
    // It stays, to say that it's gone.
    { meetingId: gone, meeting: null, whole: false },
  ]);
  await removeAllSavedIn(db, "ann", gone);
  expect((await listSaved(db, "ann")).total).toBe(4);
  expect(await listSaved(db, "ben")).toEqual({ total: 0, groups: [] });
});

test("an account stops at the limit, but keeps what it has", async () => {
  const { db, testDb } = world;
  // One statement, since hundreds are slow on a busy computer.
  await testDb.d1
    .prepare(
      "INSERT INTO saved_item SELECT 'ann', ?, ?, value FROM json_each(?)",
    )
    .bind(
      MEETING,
      transcript,
      JSON.stringify(Array.from({ length: maxSaved }, (_, n) => n)),
    )
    .run();
  expect(await saveItem(db, "ann", whole)).toBe(false);
  expect(await saveItem(db, "ann", at(0))).toBe(true);
  expect(await saveItem(db, "ben", whole)).toBe(true);
  const second = await listSaved(db, "ann", 2);
  expect(second.total).toBe(maxSaved);
  expect(second.groups[0]?.moments).toHaveLength(savedPageSize);
  expect(second.groups[0]?.moments[0]?.start).toBe(savedPageSize);
  await removeSaved(db, "ann", at(0));
  expect(await saveItem(db, "ann", whole)).toBe(true);
});

test("the export lists saved items, and deleting the account removes them", async () => {
  const { db } = world;
  await saveItem(db, "ann", whole);
  await saveItem(db, "ann", at(65_000));
  await saveItem(db, "ben", whole);
  const context = { userId: "ann", siteUrl: "https://example.org" };
  const meeting = `https://example.org/meetings/${MEETING}`;
  const file = await exportAccount(db, context, NOW);
  expect(file.savedMeetingsAndMoments).toEqual([
    { meeting, moment: null },
    { meeting, moment: { transcript, secondsIntoRecording: 65 } },
  ]);
  await world.remove("ann");
  const left = await db.selectFrom("saved_item").select("user_id").execute();
  expect(left).toEqual([{ user_id: "ben" }]);
});
