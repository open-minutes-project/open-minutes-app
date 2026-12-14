import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  clearBackgroundWork,
  createBackgroundWorkFixture,
  type BackgroundWorkFixture,
} from "./admin-jobs.fixture.ts";
import { seedBackgroundWork, seedWhisperUsage } from "./admin-jobs.seed.ts";
import { getBackgroundWork } from "./index.ts";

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

test("returns empty sections and context before any work exists", async () => {
  expect(
    await getBackgroundWork(fixture.db, { now: fixture.now, limits }),
  ).toMatchObject({
    imports: {
      enabledSources: 0,
      failingSources: 0,
      openAlerts: 0,
      current: [],
      recent: [],
    },
    transcriptions: {
      engine: "workers-ai",
      usage: { daySeconds: 0, monthSeconds: 0 },
      limits,
      budgetStop: null,
      current: [],
      recent: [],
    },
    linkChecks: { due: 0, broken: 0, current: [], recent: [] },
  });
});

test("shows current and recent imports and transcriptions with their context", async () => {
  const seeded = await seedBackgroundWork(fixture);
  const overview = await getBackgroundWork(fixture.db, {
    now: fixture.now,
    limits,
    recentLimit: 5,
  });
  expect(overview.imports).toMatchObject({
    enabledSources: 2,
    failingSources: 1,
    openAlerts: 1,
    current: [
      expect.objectContaining({
        id: seeded.currentImport,
        targetName: "Failing Source",
        requestedBy: expect.objectContaining({ name: "Console Admin" }),
      }),
    ],
    recent: [
      expect.objectContaining({
        id: seeded.recentImport,
        targetName: "Healthy Source",
      }),
    ],
  });
  expect(overview.transcriptions).toMatchObject({
    engine: "workers-ai",
    usage: { daySeconds: 5400, monthSeconds: 5400 },
    limits,
    budgetStop: null,
    current: [
      expect.objectContaining({
        id: seeded.currentScan,
        kind: "transcript_scan",
      }),
    ],
    recent: [
      expect.objectContaining({
        id: seeded.recentTranscription,
        targetName: "Business Meeting",
        targetMeeting: {
          id: fixture.meetingId,
          title: "Business Meeting",
          startAt: "2026-12-03T18:00:00Z",
          timeZone: "America/Los_Angeles",
        },
      }),
    ],
  });
});

test("shows link-check runs with how many links are due or broken", async () => {
  const seeded = await seedBackgroundWork(fixture);
  const overview = await getBackgroundWork(fixture.db, {
    now: fixture.now,
    limits,
    recentLimit: 5,
  });
  expect(overview.linkChecks).toMatchObject({
    due: 2,
    broken: 1,
    current: [expect.objectContaining({ id: seeded.currentLink })],
    recent: [expect.objectContaining({ id: seeded.recentLink })],
  });
});

test("reports the current budget-stop reason against the configured limits", async () => {
  await seedWhisperUsage(fixture.db, fixture.now);
  const overview = await getBackgroundWork(fixture.db, {
    now: fixture.now,
    limits: { dayMinutes: 150, monthMinutes: 60 },
  });
  expect(overview.transcriptions.budgetStop).toBe(
    "paused: approaching the monthly transcription cap",
  );
});
