import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  clearBackgroundWork,
  createBackgroundWorkFixture,
  type BackgroundWorkFixture,
} from "./admin-jobs.fixture.ts";
import { seedBackgroundWork, seedWhisperUsage } from "./admin-jobs.seed.ts";
import { getAdminOverview, listActivity } from "./index.ts";

let fixture: BackgroundWorkFixture;
const limits = { dayMinutes: 150, monthMinutes: 4500 };

beforeAll(async () => {
  fixture = await createBackgroundWorkFixture();
});

beforeEach(async () => {
  await clearBackgroundWork(fixture.db);
});

afterAll(async () => {
  await fixture.testDb.dispose();
});

test("returns empty counts and context before any work exists", async () => {
  expect(
    await getAdminOverview(fixture.db, { now: fixture.now, limits }),
  ).toMatchObject({
    jobs: { queued: 0, running: 0, oldestQueuedAt: null, failedSince: 0 },
    sources: { enabled: 0, failing: 0, openAlerts: 0 },
    transcription: {
      engine: "workers-ai",
      usage: { daySeconds: 0, monthSeconds: 0 },
      limits,
      budgetStop: null,
    },
    links: { due: 0, broken: 0 },
    attention: { failedRuns: [], alerts: [] },
  });
});

test("names each run's source or meeting and who requested it", async () => {
  const seeded = await seedBackgroundWork(fixture);
  const { rows } = await listActivity(fixture.db, {});
  expect(rows.find((run) => run.id === seeded.currentImport)).toMatchObject({
    targetName: "Failing Source",
    requestedBy: expect.objectContaining({ name: "Console Admin" }),
  });
  expect(rows.find((run) => run.id === seeded.recentImport)).toMatchObject({
    targetName: "Healthy Source",
  });
  expect(
    rows.find((run) => run.id === seeded.recentTranscription),
  ).toMatchObject({
    targetName: "Business Meeting",
    targetMeeting: {
      id: fixture.meetingId,
      title: "Business Meeting",
      startAt: "2026-12-03T18:00:00Z",
      timeZone: "America/Los_Angeles",
    },
  });
  expect(rows.find((run) => run.id === seeded.currentScan)).toMatchObject({
    kind: "transcript_scan",
    targetName: null,
  });
});

test("reports Whisper usage and the current budget-stop reason", async () => {
  await seedWhisperUsage(fixture.db, fixture.now);
  const overview = await getAdminOverview(fixture.db, {
    now: fixture.now,
    limits: { dayMinutes: 150, monthMinutes: 60 },
  });
  expect(overview.transcription.budgetStop).toBe(
    "paused: approaching the monthly transcription cap",
  );
});
