import type { CompiledQuery } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  buildNameSpeakers,
  createProposal,
  getMeetingTranscripts,
  getSpeakerSheet,
  listProposals,
  listSpeakerCandidates,
  saveTranscript,
  type Db,
  type SpeakerChanges,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const meetings = [
  "meeting_01m9pc0000000000000000000a",
  "meeting_01m9pc0000000000000000000b",
] as const;
const transcripts = [
  "artifact_01m9pc0000000000000000000a",
  "artifact_01m9pc0000000000000000000b",
] as const;
const versions = [
  "artifact_version_01m9pc0000000000000000000a",
  "artifact_version_01m9pc0000000000000000000b",
] as const;
const redone = "artifact_version_01m9pc0000000000000000000c";
const context = {
  actor: { id: "user-admin", role: "admin" },
  note: "Roll call",
  now: "2026-12-13T12:00:00.000Z",
};
const long =
  "I have read the staff report twice and I still have a question about the cost.";
const segments = [
  { start: 0, text: "Commissioner Savas, go ahead.", speaker: 1 },
  { start: 2000, text: long, speaker: 2 },
  { start: 9000, text: "Thank you, Commissioner Savas.", speaker: 1 },
  {
    start: 12_000,
    text: "My name is Priya Raman and I live here.",
    speaker: 3,
  },
  { start: 15_000, text: "The budget is on page two.", speaker: 4 },
];

/**
 * Runs statements in one batch, as the web app does.
 * @param statements Compiled queries.
 * @returns Nothing.
 */
async function run(statements: readonly CompiledQuery[]): Promise<void> {
  await testDb.d1.batch(
    statements.map((s) =>
      testDb.d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
}

/**
 * Names speakers of the first transcript.
 * @param speakers Who they are, by number.
 * @returns How many statements it took.
 */
async function name(speakers: SpeakerChanges["speakers"]): Promise<number> {
  const statements = await buildNameSpeakers(
    db,
    { artifactId: transcripts[0], versionId: versions[0], speakers },
    context,
  );
  if (statements!.length > 0) await run(statements!);
  return statements!.length;
}

/**
 * The labels shown on a meeting's page.
 * @param meetingId The meeting.
 * @returns Status, name and title by speaker number.
 */
async function labels(meetingId: string): Promise<Record<number, string>> {
  const [transcript] = await getMeetingTranscripts(db, meetingId);
  return Object.fromEntries(
    transcript!.speakers.map((s) => [
      s.speaker,
      `${s.status}: ${[s.name, s.role].filter(Boolean).join(", ")}`,
    ]),
  );
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  ({ db } = testDb);
  await db
    .insertInto("auth_user")
    .values({
      id: "user-admin",
      name: "Admin",
      email: "admin@example.org",
      role: "admin",
      created_at: context.now,
      updated_at: context.now,
    })
    .execute();
  for (const [i, id] of meetings.entries()) {
    /* oxlint-disable no-await-in-loop -- two meetings, in order */
    await db
      .insertInto("meeting")
      .values({
        id,
        title: "Business Meeting",
        start_at: `2026-12-0${i + 1}T18:00:00Z`,
        time_zone: "America/Los_Angeles",
      })
      .execute();
    await db
      .insertInto("meeting_body")
      .values({ meeting_id: id, body_id: bcc })
      .execute();
    await db
      .insertInto("artifact")
      .values({
        id: transcripts[i]!,
        meeting_id: id,
        type: "transcript",
        origin: "machine",
      })
      .execute();
    await addVersion(i, versions[i]!);
    /* oxlint-enable no-await-in-loop */
  }
});

/**
 * Adds a version of a transcript and stores its lines.
 * @param i Which transcript.
 * @param versionId The version.
 * @returns Nothing.
 */
async function addVersion(i: number, versionId: string): Promise<void> {
  await db
    .insertInto("artifact_version")
    .values({
      id: versionId,
      artifact_id: transcripts[i]!,
      source_url: "https://example.org/audio.mp3",
      retrieved_at: context.now,
    })
    .execute();
  await saveTranscript(db, {
    artifactId: transcripts[i]!,
    versionId,
    segments,
    model: "example",
  });
}

afterAll(async () => {
  await testDb.dispose();
});

describe("speaker names", () => {
  test("nobody is likely before anyone is named in the body", async () => {
    // The board has members on record, but they aren't used.
    expect(await listSpeakerCandidates(db, meetings[0])).toEqual([]);
    expect(await labels(meetings[0])).toEqual({});
  });

  test("the sheet shows what each speaker said, most words first", async () => {
    const sheet = await getSpeakerSheet(db, transcripts[0]);
    expect(sheet!.speakers.map((s) => s.speaker)).toEqual([2, 3, 1, 4]);
    expect(sheet!.speakers[0]).toMatchObject({
      quotes: [
        { start: 2000, before: "Commissioner Savas, go ahead.", text: long },
      ],
      current: null,
      likely: null,
    });
  });
});

describe("naming speakers", () => {
  test("confirmed names, commenters and staff replace the numbers", async () => {
    const paul = {
      kind: "named",
      personId: null,
      name: "Paul Savas",
      role: "Commissioner",
    } as const;
    await name({
      2: paul,
      3: { kind: "commenter" },
      4: {
        kind: "named",
        personId: null,
        name: "Lena Ortiz",
        role: "Budget Manager",
      },
    });
    expect(await labels(meetings[0])).toEqual({
      2: "confirmed: Paul Savas, Commissioner",
      3: "commenter: Public commenter 1",
      4: "confirmed: Lena Ortiz, Budget Manager",
    });
    // Saying the same again changes nothing.
    expect(await name({ 2: paul })).toBe(0);
    const events = await db
      .selectFrom("audit_event")
      .select(["target_id", "field"])
      .where("action", "=", "speaker.name")
      .execute();
    expect(events).toHaveLength(3);
    expect(events[0]!.target_id).toBe(meetings[0]);
  });
});

describe("after speakers are named", () => {
  test("someone named once is offered at the body's other meetings", async () => {
    const people = await listSpeakerCandidates(db, meetings[1]);
    expect(people.toSorted((a, b) => a.name.localeCompare(b.name))).toEqual([
      { personId: null, name: "Lena Ortiz", role: "Budget Manager" },
      { personId: null, name: "Paul Savas", role: "Commissioner" },
    ]);
  });

  test("someone named once is likely when called on elsewhere", async () => {
    expect(await labels(meetings[1])).toEqual({
      2: "likely: Paul Savas, Commissioner",
    });
  });

  test("a speaker marked unknown gets no suggestion", async () => {
    await name({ 2: { kind: "unnamed" } });
    expect(await labels(meetings[0])).not.toHaveProperty("2");
  });
});

describe("speaker names are safe", () => {
  test("a commenter's name can't be stored", async () => {
    await expect(
      db
        .insertInto("transcript_speaker")
        .values({
          artifact_version_id: versions[1],
          speaker: 3,
          kind: "commenter",
          person_id: null,
          name: "Priya Raman",
          role: null,
          confirmed_at: context.now,
        })
        .execute(),
    ).rejects.toThrow(/CHECK/u);
  });

  test("names don't carry over to a transcript made again", async () => {
    await addVersion(0, redone);
    expect(await labels(meetings[0])).toEqual({});
    expect(
      await buildNameSpeakers(
        db,
        {
          artifactId: transcripts[0],
          versionId: versions[0],
          speakers: { 1: { kind: "commenter" } },
        },
        context,
      ),
    ).toBeUndefined();
  });

  test("names can wait for review as a proposal", async () => {
    await createProposal(db, {
      kind: "speakers",
      targetId: meetings[0],
      changes: { speakers: { 1: { kind: "commenter" } } },
      base: {},
      reason: "She says so",
      evidenceUrl: null,
      proposedBy: "user-admin",
      now: context.now,
    });
    expect(await listProposals(db, { kind: "speakers" })).toHaveLength(1);
  });
});
