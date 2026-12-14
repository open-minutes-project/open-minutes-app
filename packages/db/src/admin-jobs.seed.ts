import type { BackgroundWorkFixture } from "./admin-jobs.fixture.ts";
/** Seeded runs and context for the Background work console tests. */
import {
  claimJobRun,
  completeJobRun,
  createJobRun,
  jobDedupKeyForImport,
  jobDedupKeyForTranscription,
  LINK_CHECK_DEDUP_KEY,
  newTypeId,
  TRANSCRIPT_SCAN_DEDUP_KEY,
  type Db,
} from "./index.ts";

/** IDs created by the main fixture for assertions. */
export interface SeededBackgroundWork {
  sourceA: string;
  sourceB: string;
  currentImport: string;
  recentImport: string;
  currentScan: string;
  recentTranscription: string;
  currentLink: string;
  recentLink: string;
}

/**
 * Seeds enabled, disabled and failing sources with last import runs.
 * @param fixture The database.
 * @returns Source and import-run IDs.
 */
async function seedSources(fixture: BackgroundWorkFixture) {
  const { db } = fixture;
  const sourceA = newTypeId("source");
  const sourceB = newTypeId("source");
  const sourceOff = newTypeId("source");
  const runA = newTypeId("import_run");
  const runB = newTypeId("import_run");
  const runOff = newTypeId("import_run");
  await db
    .insertInto("source")
    .values([
      { id: sourceA, plugin_id: "example", name: "Failing Source", enabled: 1 },
      { id: sourceB, plugin_id: "example", name: "Healthy Source", enabled: 1 },
      { id: sourceOff, plugin_id: "example", name: "Off Source", enabled: 0 },
    ])
    .execute();
  const base = {
    trigger: "schedule" as const,
    plugin_id: "example",
    plugin_version: "1",
    started_at: "2026-12-14T10:00:00.000Z",
  };
  await db
    .insertInto("import_run")
    .values([
      { id: runA, source_id: sourceA, status: "failed", ...base },
      { id: runB, source_id: sourceB, status: "succeeded", ...base },
      { id: runOff, source_id: sourceOff, status: "failed", ...base },
    ])
    .execute();
  for (const [id, runId] of [
    [sourceA, runA],
    [sourceB, runB],
    [sourceOff, runOff],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- three short fixture updates
    await db
      .updateTable("source")
      .set({ last_run_id: runId })
      .where("id", "=", id)
      .execute();
  }
  return { sourceA, sourceB, runA, runB };
}

/**
 * Seeds one open and one resolved source alert.
 * @param db The database.
 * @param seeded The source and run IDs.
 * @returns Nothing.
 */
async function seedAlerts(
  db: Db,
  seeded: Awaited<ReturnType<typeof seedSources>>,
): Promise<void> {
  await db
    .insertInto("source_alert")
    .values([
      {
        id: newTypeId("source_alert"),
        source_id: seeded.sourceA,
        kind: "failing",
        opened_run_id: seeded.runA,
        opened_at: "2026-12-14T12:00:00.000Z",
      },
      {
        id: newTypeId("source_alert"),
        source_id: seeded.sourceB,
        kind: "empty",
        opened_run_id: seeded.runB,
        opened_at: "2026-12-14T12:00:00.000Z",
        resolved_at: "2026-12-14T12:00:00.000Z",
      },
    ])
    .execute();
}

/**
 * Seeds current and completed import job runs.
 * @param fixture The database and admin.
 * @param sourceA The failing source.
 * @param sourceB The healthy source.
 * @returns The import job IDs.
 */
async function seedImportJobs(
  fixture: BackgroundWorkFixture,
  sourceA: string,
  sourceB: string,
) {
  const { db, admin, now } = fixture;
  const currentImport = await createJobRun(fixture.testDb.d1, {
    kind: "import",
    trigger: "manual",
    targetId: sourceA,
    requestedBy: admin,
    dedupKey: jobDedupKeyForImport(sourceA),
    queuedAt: now.toISOString(),
  });
  const recentImport = await createJobRun(fixture.testDb.d1, {
    kind: "import",
    trigger: "schedule",
    targetId: sourceB,
    dedupKey: jobDedupKeyForImport(sourceB),
    queuedAt: now.toISOString(),
  });
  await claimJobRun(db, recentImport, now.toISOString());
  await completeJobRun(db, recentImport, {
    status: "succeeded",
    summary: {
      meetingsListed: 4,
      meetingsCreated: 2,
      meetingsUpdated: 2,
    },
    at: now.toISOString(),
  });
  return { currentImport, recentImport };
}

/**
 * Seeds current and completed transcript job runs.
 * @param fixture The database and admin.
 * @returns The created job IDs.
 */
async function seedTranscriptRuns(fixture: BackgroundWorkFixture) {
  const { db, admin, now, meetingId } = fixture;
  const currentScan = await createJobRun(fixture.testDb.d1, {
    kind: "transcript_scan",
    trigger: "schedule",
    dedupKey: TRANSCRIPT_SCAN_DEDUP_KEY,
    queuedAt: now.toISOString(),
  });
  const recentTranscription = await createJobRun(fixture.testDb.d1, {
    kind: "transcription",
    trigger: "manual",
    targetId: meetingId,
    requestedBy: admin,
    dedupKey: jobDedupKeyForTranscription(meetingId),
    queuedAt: now.toISOString(),
  });
  await claimJobRun(db, recentTranscription, now.toISOString());
  await completeJobRun(db, recentTranscription, {
    status: "succeeded",
    summary: { outcome: "transcription", meetings: 1 },
    at: now.toISOString(),
  });
  return { currentScan, recentTranscription };
}

/**
 * Seeds link-health rows with due, fresh and broken states.
 * @param db The database.
 * @param now The current time.
 * @returns Nothing.
 */
async function seedLinkRows(db: Db, now: Date): Promise<void> {
  const old = new Date(now.getTime() - 8 * 86_400_000).toISOString();
  await db
    .insertInto("link_check")
    .values([
      { url: "https://example.org/unchecked", status: "unchecked" },
      { url: "https://example.org/old", status: "ok", checked_at: old },
      {
        url: "https://example.org/fresh",
        status: "ok",
        checked_at: now.toISOString(),
      },
      {
        url: "https://example.org/broken",
        status: "broken",
        checked_at: now.toISOString(),
      },
    ])
    .execute();
}

/**
 * Seeds active and completed link-check job runs.
 * @param fixture The database and admin.
 * @returns The link job IDs.
 */
async function seedLinkJobs(fixture: BackgroundWorkFixture) {
  const { db, admin, now } = fixture;
  const currentLink = await createJobRun(fixture.testDb.d1, {
    kind: "link_check",
    trigger: "manual",
    requestedBy: admin,
    dedupKey: "link-current",
    queuedAt: now.toISOString(),
  });
  const recentLink = await createJobRun(fixture.testDb.d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: LINK_CHECK_DEDUP_KEY,
    queuedAt: now.toISOString(),
  });
  await claimJobRun(db, recentLink, now.toISOString());
  await completeJobRun(db, recentLink, {
    status: "succeeded",
    summary: { checked: 3, broken: 0, archived: 1, saveRequests: 1 },
    at: now.toISOString(),
  });
  return { currentLink, recentLink };
}

/**
 * Seeds 90 minutes of Workers AI usage for today and this month.
 * @param db The database.
 * @param now The current time.
 * @returns Nothing.
 */
export async function seedWhisperUsage(db: Db, now: Date): Promise<void> {
  await db
    .insertInto("transcription_job")
    .values({
      youtube_id: "usage-video",
      workflow_id: "",
      status: "done",
      engine: "workers-ai",
      model: null,
      archive_item: "usage-item",
      audio_file: "usage.mp3",
      audio_seconds: 5400,
      started_at: now.toISOString(),
      finished_at: now.toISOString(),
      error: null,
      worker_id: null,
      lease_until: null,
      attempts: 0,
      job_run_id: null,
    })
    .execute();
}

/**
 * Seeds the complete console fixture.
 * @param fixture The database and admin.
 * @returns The IDs for assertions.
 */
export async function seedBackgroundWork(
  fixture: BackgroundWorkFixture,
): Promise<SeededBackgroundWork> {
  const sources = await seedSources(fixture);
  await seedAlerts(fixture.db, sources);
  const imports = await seedImportJobs(
    fixture,
    sources.sourceA,
    sources.sourceB,
  );
  const transcripts = await seedTranscriptRuns(fixture);
  await seedLinkRows(fixture.db, fixture.now);
  const links = await seedLinkJobs(fixture);
  await seedWhisperUsage(fixture.db, fixture.now);
  return { ...sources, ...imports, ...transcripts, ...links };
}
