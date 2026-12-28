import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { listSpeakerCandidates, type Db } from "./index.ts";
import { mergePeople } from "./speaker-candidates.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";

let testDb: TestDatabase;
let db: Db;

/**
 * Adds a meeting whose agenda names some officials.
 * @param letter Tells its IDs apart.
 * @param startAt When it starts.
 * @param officials Who the agenda names; the first ran the meeting.
 * @returns The meeting's ID.
 */
async function addMeeting(
  letter: string,
  startAt: string,
  officials: string[],
): Promise<string> {
  const id = `meeting_01m9pc0000000000000000001${letter}`;
  const agenda = `artifact_01m9pc0000000000000000001${letter}`;
  await db
    .insertInto("meeting")
    .values({
      id,
      title: "Business meeting",
      start_at: startAt,
      time_zone: "America/Los_Angeles",
    })
    .execute();
  await db
    .insertInto("meeting_body")
    .values({ meeting_id: id, body_id: bcc })
    .execute();
  await db
    .insertInto("artifact")
    .values({ id: agenda, meeting_id: id, type: "agenda" })
    .execute();
  const rows = officials.map((name, i) => ({
    artifact_id: agenda,
    name,
    title: i === 0 ? "Chair" : "Commissioner",
    presided: i === 0 ? 1 : 0,
  }));
  await db.insertInto("document_official").values(rows).execute();
  return id;
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  ({ db } = testDb);
});

afterAll(async () => {
  await testDb.dispose();
});

describe("listSpeakerCandidates", () => {
  test("carries names to nearby meetings, but not who ran them", async () => {
    await addMeeting("a", "2026-05-01T17:00:00Z", ["Ana Bell", "Omar Haddad"]);
    const june = await addMeeting("b", "2026-06-01T17:00:00Z", [
      "June Whitlock",
      "Omar Haddad",
    ]);
    await addMeeting("c", "2025-01-01T17:00:00Z", ["Rosa Delgado"]);
    const people = await listSpeakerCandidates(db, june);
    expect(people.map((p) => p.name).toSorted()).toEqual([
      "Ana Bell",
      "June Whitlock",
      "Omar Haddad",
    ]);
    expect(people.find((p) => p.name === "June Whitlock")).toMatchObject({
      listed: true,
      presided: true,
    });
    expect(people.find((p) => p.name === "Ana Bell")).toEqual({
      personId: null,
      name: "Ana Bell",
      role: "Chair",
    });
  });
});

describe("mergePeople", () => {
  test("joins a surname to the full name", () => {
    expect(
      mergePeople([
        { personId: null, name: "Haddad", role: "Commissioner", listed: true },
        { personId: null, name: "Omar Haddad", role: "Commissioner" },
      ]),
    ).toEqual([
      {
        personId: null,
        name: "Omar Haddad",
        role: "Commissioner",
        listed: true,
      },
    ]);
  });

  test("keeps people who share a surname apart", () => {
    const people = ["Omar Haddad", "Sara Haddad", "Haddad"].map((name) => ({
      personId: null,
      name,
      role: null,
    }));
    expect(mergePeople(people).map((p) => p.name)).toEqual([
      "Omar Haddad",
      "Sara Haddad",
    ]);
  });
});
