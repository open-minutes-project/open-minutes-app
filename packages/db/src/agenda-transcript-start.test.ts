import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  createAdminEditFixture,
  runAdminEditStatements,
  type AdminEditFixture,
} from "./admin-edits.fixture.ts";
import {
  getMeeting,
  listFieldProvenance,
  newTypeId,
  parseTranscriptStartInput,
  planTranscriptStart,
  type TranscriptStartInput,
} from "./index.ts";

/** The seeded Clackamas County business meeting and one of its items. */
const meetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const itemId = "agenda_item_01m9nx1hnpevpbe0zk595ddefj";

let fixture: AdminEditFixture;
let transcriptId: string;
let videoId: string;

/**
 * Adds an artifact to the seeded meeting.
 * @param type Its type.
 * @returns Its ID.
 */
async function addArtifact(type: "transcript" | "video"): Promise<string> {
  const id = newTypeId("artifact");
  await fixture.db
    .insertInto("artifact")
    .values({
      id,
      meeting_id: meetingId,
      type,
      title: type,
      origin: type === "transcript" ? "machine" : null,
    })
    .execute();
  return id;
}

beforeAll(async () => {
  fixture = await createAdminEditFixture();
  transcriptId = await addArtifact("transcript");
  videoId = await addArtifact("video");
});

afterAll(async () => {
  await fixture.testDb.dispose();
});

describe("parseTranscriptStartInput", () => {
  test("reads an offset, or null to remove one", () => {
    expect(
      parseTranscriptStartInput({ artifactId: "artifact_x", offset: 1000 }),
    ).toEqual({ artifactId: "artifact_x", offset: 1000 });
    expect(parseTranscriptStartInput({ artifactId: null })).toBeNull();
  });

  test("rejects estimates it can't store exactly", () => {
    for (const offset of [-1, 1.5, "60"]) {
      expect(
        parseTranscriptStartInput({ artifactId: "artifact_x", offset }),
      ).toBeUndefined();
    }
    expect(parseTranscriptStartInput("nope")).toBeUndefined();
  });
});

/**
 * Who makes the annotations, and the recording they checked.
 * @returns The edit context.
 */
function context() {
  return {
    actor: fixture.admin,
    now: fixture.now,
    evidenceUrl: "https://www.youtube.com/watch?v=WihTFpJ9XLA&t=65s",
  };
}

/**
 * Plans and applies an annotation, failing if it's refused.
 * @param start Where the item starts, or null.
 * @returns Nothing.
 */
async function apply(start: TranscriptStartInput): Promise<void> {
  const plan = await planTranscriptStart(fixture.db, itemId, start, context());
  if (!plan.ok) throw new Error(plan.message);
  await runAdminEditStatements(fixture.testDb, plan.statements);
}

/**
 * The item's stored start, as the meeting page reads it.
 * @param id The agenda item.
 * @returns Its start, or null.
 */
async function startOf(id: string) {
  const meeting = await getMeeting(fixture.db, meetingId);
  return meeting?.agendaItems.find((i) => i.id === id)?.transcriptStart;
}

test("a verified start is stored, locked and audited", async () => {
  await apply({ artifactId: transcriptId, offset: 65_000 });
  expect(await startOf(itemId)).toEqual({
    artifactId: transcriptId,
    offset: 65_000,
  });
  const locks = await listFieldProvenance(fixture.db, itemId);
  expect(locks.find((l) => l.field === "transcript_start")?.locked).toBe(true);
  const audit = await fixture.db
    .selectFrom("audit_event")
    .select(["action", "evidence_url"])
    .where("target_id", "=", itemId)
    .executeTakeFirstOrThrow();
  expect(audit).toEqual({
    action: "agenda_item.transcript_start",
    evidence_url: context().evidenceUrl,
  });
});

test("other items keep no start", async () => {
  expect(await startOf("agenda_item_01m9nx1hnpfe18zzq3r1tjq2hb")).toBeNull();
});

test("a start only points into one of the meeting's transcripts", async () => {
  expect(
    await planTranscriptStart(
      fixture.db,
      itemId,
      { artifactId: videoId, offset: 0 },
      context(),
    ),
  ).toMatchObject({ ok: false, status: 422 });
  expect(
    await planTranscriptStart(fixture.db, "agenda_item_nope", null, context()),
  ).toMatchObject({ ok: false, status: 404 });
});

test("a start can be removed", async () => {
  await apply(null);
  expect(await startOf(itemId)).toBeNull();
});

test("deleting the transcript clears the reference", async () => {
  await apply({ artifactId: transcriptId, offset: 0 });
  await fixture.db
    .deleteFrom("artifact")
    .where("id", "=", transcriptId)
    .execute();
  expect(await startOf(itemId)).toBeNull();
});
