import { getPluginVersion, saveTestReport } from "@pma/db";
import type { TestRun } from "@pma/plugins";
import { z } from "zod";

const date = z.iso.date("Use a date such as 2026-12-01");

const testForm = z.strictObject({
  config: z.string(),
  from: date,
  to: date,
});

/**
 * Runs a saved version against settings and dates, storing nothing but the
 * report: it lists meetings and reads the first.
 * @param event The current request.
 * @returns What each step returned.
 */
export default defineEventHandler(async (event): Promise<TestRun> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const db = useDb(event);
  const version = await getPluginVersion(
    db,
    pluginIdParam(event),
    getRouterParam(event, "versionId") ?? "",
  );
  if (!version) {
    throw createError({ statusCode: 404, statusMessage: "No such version" });
  }
  const parsed = testForm.safeParse(await readBody(event));
  let config: unknown;
  try {
    config = JSON.parse(parsed.data?.config.trim() || "{}");
  } catch {
    config = undefined;
  }
  if (!parsed.success || config === undefined) {
    throw createError({
      statusCode: 422,
      statusMessage: "The test has problems",
      data: {
        issues: parsed.success
          ? ["Settings: not valid JSON"]
          : parsed.error.issues.map((i) => i.message),
      },
    });
  }
  const { from, to } = parsed.data;
  const now = new Date().toISOString();
  const run = await usePluginService(event)
    .testRun(version.code, config, { from, to }, now)
    .catch(sandboxFailed);
  await saveTestReport(db, version.id, {
    at: now,
    config,
    range: { from, to },
    listed: run.listing?.ok ? "ok" : (run.listing?.error ?? null),
    read:
      run.meeting === null ? null : run.meeting.ok ? "ok" : run.meeting.error,
  });
  return run;
});
