import { afterAll, beforeAll, expect, test } from "vitest";

import {
  createAdminEditFixture,
  runAdminEditStatements,
  type AdminEditFixture,
} from "./admin-edits.fixture.ts";
import {
  ADMIN_MEETING_FIELDS,
  MEETING_FIELDS,
  adminMeetingFieldValues,
  buildAdminMeetingEdit,
  buildMeetingEdit,
  changedAdminMeetingFields,
  listFieldProvenance,
  normalizeAdminMeetingInput,
  type AdminMeetingChanges,
  type EditErrors,
} from "./index.ts";

let fixture: AdminEditFixture;

beforeAll(async () => {
  fixture = await createAdminEditFixture();
});

afterAll(async () => {
  await fixture.testDb.dispose();
});

/**
 * Asserts a normalization result failed and returns its field errors.
 * @param result A normalization result.
 * @returns Its field errors.
 */
function invalidErrors(
  result: ReturnType<typeof normalizeAdminMeetingInput>,
): EditErrors {
  expect(result.ok).toBe(false);
  return (result as { ok: false; errors: EditErrors }).errors;
}

test("contributor meeting fields stay narrower than admin fields", () => {
  expect(MEETING_FIELDS).toEqual(["title", "status", "start_at", "location"]);
  expect(ADMIN_MEETING_FIELDS).toEqual([
    "title",
    "status",
    "start_at",
    "end_at",
    "time_zone",
    "location",
    "closed",
    "url",
  ]);
});

test("meeting wall-clock values use the time zone chosen in one save", () => {
  const base = {
    title: "December Meeting",
    status: "scheduled",
    date: "2026-12-03",
    time: "18:30",
    location: "City Hall",
    closed: false,
    url: "",
  };
  expect(
    normalizeAdminMeetingInput({
      ...base,
      timeZone: "America/Los_Angeles",
      endDate: "2026-12-03",
      endTime: "20:00",
      url: "https://example.org/meeting",
    }),
  ).toEqual({
    ok: true,
    changes: {
      title: "December Meeting",
      status: "scheduled",
      time_zone: "America/Los_Angeles",
      start_at: "2026-12-04T02:30:00Z",
      end_at: "2026-12-04T04:00:00Z",
      location: "City Hall",
      closed: false,
      url: "https://example.org/meeting",
    },
  });
  expect(
    normalizeAdminMeetingInput({
      ...base,
      timeZone: "America/New_York",
      endDate: "",
      endTime: "",
      location: "",
    }),
  ).toMatchObject({
    ok: true,
    changes: {
      start_at: "2026-12-03T23:30:00Z",
      end_at: null,
      location: null,
      url: null,
    },
  });
});

test("meeting wall-clock conversion follows daylight saving time", () => {
  expect(
    normalizeAdminMeetingInput({
      title: "Summer Meeting",
      status: "scheduled",
      timeZone: "America/Los_Angeles",
      date: "2026-07-04",
      time: "18:30",
      endDate: "",
      endTime: "",
      location: "",
      closed: false,
      url: "",
    }),
  ).toMatchObject({ ok: true, changes: { start_at: "2026-07-05T01:30:00Z" } });
});

test("meeting normalization reports every invalid field", () => {
  const errors = invalidErrors(
    normalizeAdminMeetingInput({
      title: "",
      status: "maybe",
      timeZone: "Mars/Olympus",
      date: "2026-02-30",
      time: "25:00",
      endDate: "2026-12-03",
      endTime: "",
      location: "x",
      closed: "no",
      url: "ftp://example.org",
    }),
  );
  expect(Object.keys(errors)).toEqual(
    expect.arrayContaining([
      "title",
      "status",
      "timeZone",
      "date",
      "time",
      "endTime",
      "closed",
      "url",
    ]),
  );
});

test("meeting normalization rejects an end before its start", () => {
  const errors = invalidErrors(
    normalizeAdminMeetingInput({
      title: "Meeting",
      status: "scheduled",
      timeZone: "America/Los_Angeles",
      date: "2026-12-03",
      time: "18:00",
      endDate: "2026-12-03",
      endTime: "17:59",
      location: "",
      closed: false,
      url: "",
    }),
  );
  expect(errors.endTime).toBe("The end time must not be before the start time");
});

test("an admin meeting edit locks and audits only changed fields", async () => {
  const changes: AdminMeetingChanges = {
    title: "Renamed Meeting",
    status: "rescheduled",
    start_at: "2026-12-03T23:00:00Z",
    end_at: "2026-12-04T01:00:00Z",
    time_zone: "America/New_York",
    location: "City Hall",
    closed: true,
    url: "https://example.org/meeting",
  };
  const statements = await buildAdminMeetingEdit(
    fixture.db,
    fixture.meetingId,
    changes,
    { actor: fixture.admin, now: fixture.now },
  );
  await runAdminEditStatements(fixture.testDb, statements!);
  expect(await adminMeetingFieldValues(fixture.db, fixture.meetingId)).toEqual(
    changes,
  );
  expect(
    (await listFieldProvenance(fixture.db, fixture.meetingId))
      .map((p) => p.field)
      .toSorted(),
  ).toEqual([
    "closed",
    "end_at",
    "start_at",
    "status",
    "time_zone",
    "title",
    "url",
  ]);
  const audit = await fixture.db
    .selectFrom("audit_event")
    .select(["field", "before", "after", "actor_id", "actor_role", "at"])
    .where("target_id", "=", fixture.meetingId)
    .execute();
  expect(audit).toHaveLength(7);
  expect(audit).toContainEqual({
    field: "title",
    before: JSON.stringify("Regular Meeting"),
    after: JSON.stringify("Renamed Meeting"),
    actor_id: fixture.admin.id,
    actor_role: "admin",
    at: fixture.now,
  });
});

test("saving no meeting changes adds no locks or audit events", async () => {
  const locks = await listFieldProvenance(fixture.db, fixture.meetingId);
  const auditBefore = await fixture.db
    .selectFrom("audit_event")
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow();
  const current = await adminMeetingFieldValues(fixture.db, fixture.meetingId);
  expect(
    changedAdminMeetingFields(current!, { title: current!.title }),
  ).toEqual([]);
  expect(
    await buildAdminMeetingEdit(
      fixture.db,
      fixture.meetingId,
      { title: current!.title },
      { actor: fixture.admin, now: fixture.now },
    ),
  ).toEqual([]);
  expect(await listFieldProvenance(fixture.db, fixture.meetingId)).toHaveLength(
    locks.length,
  );
  const auditAfter = await fixture.db
    .selectFrom("audit_event")
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow();
  expect(Number(auditAfter.count)).toBe(Number(auditBefore.count));
});

test("the meeting builder refuses invalid direct changes", async () => {
  await expect(
    buildAdminMeetingEdit(
      fixture.db,
      fixture.meetingId,
      { title: "" },
      { actor: fixture.admin, now: fixture.now },
    ),
  ).rejects.toThrow("Enter the meeting's title");
});

test.each([
  ["an admin's edit", buildAdminMeetingEdit, "2026-12-03T01:00:00Z"],
  ["an approved suggestion", buildMeetingEdit, "2026-12-03T02:00:00Z"],
])("%s of the start time makes it known", async (by, build, start) => {
  const { db, testDb, meetingId, admin: actor, now } = fixture;
  const unknown = async () =>
    await db
      .selectFrom("meeting")
      .select("start_time_unknown")
      .where("id", "=", meetingId)
      .executeTakeFirstOrThrow();
  await db
    .updateTable("meeting")
    .set({ start_time_unknown: 1 })
    .where("id", "=", meetingId)
    .execute();
  const title = await build(db, meetingId, { title: by }, { actor, now });
  await runAdminEditStatements(testDb, title!);
  expect(await unknown()).toEqual({ start_time_unknown: 1 });
  const time = await build(db, meetingId, { start_at: start }, { actor, now });
  await runAdminEditStatements(testDb, time!);
  expect(await unknown()).toEqual({ start_time_unknown: 0 });
});
