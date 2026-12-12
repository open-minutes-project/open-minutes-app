/** A source and how its imports have gone. */
interface SourceStatus {
  id: string;
  pluginId: string;
  name: string;
  enabled: boolean;
  lastSuccessAt: string | null;
  lastRun: { id: string; status: string; startedAt: string } | null;
}

/**
 * Every configured source with its last run and last successful import.
 * @param event The current request.
 * @returns The sources, by name.
 */
export default defineEventHandler(async (event): Promise<SourceStatus[]> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const rows = await useDb(event)
    .selectFrom("source as s")
    .leftJoin("import_run as r", "r.id", "s.last_run_id")
    .select([
      "s.id",
      "s.plugin_id as pluginId",
      "s.name",
      "s.enabled",
      "s.last_success_at as lastSuccessAt",
      "r.id as runId",
      "r.status as runStatus",
      "r.started_at as runStartedAt",
    ])
    .orderBy("s.name")
    .execute();
  return rows.map(({ runId, runStatus, runStartedAt, enabled, ...source }) =>
    Object.assign(source, {
      enabled: enabled === 1,
      lastRun:
        runId && runStatus && runStartedAt
          ? { id: runId, status: runStatus, startedAt: runStartedAt }
          : null,
    }),
  );
});
