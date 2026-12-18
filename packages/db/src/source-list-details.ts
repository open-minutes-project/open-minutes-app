/**
 * What the admin sources list shows beside each source (issue #144): its
 * places, coverage and backfill, read for one page of sources at a time.
 */
import { backfillProgress } from "./backfill-plan.ts";
import type { Db } from "./index.ts";
import type { ImportStatus, SourceAlertKind } from "./schema-imports.ts";
import type { SourceListPage, SourceListRow } from "./source-list.ts";

/** A source as the list's query selects it. */
export interface SourcePageRow {
  id: string;
  name: string;
  pluginId: string;
  enabled: number;
  lastSuccessAt: string | null;
  runId: string | null;
  runStatus: ImportStatus | null;
  runStartedAt: string | null;
  alertKind: SourceAlertKind | null;
  alertOpenedAt: string | null;
}

/**
 * The plugins and places the filters can choose from.
 * @param db The database.
 * @returns Plugins in use and places with a mapped source.
 */
export async function listChoices(
  db: Db,
): Promise<Pick<SourceListPage, "plugins" | "places">> {
  const [plugins, places] = await Promise.all([
    db
      .selectFrom("source")
      .select("plugin_id")
      .distinct()
      .orderBy("plugin_id")
      .execute(),
    db
      .selectFrom("source_body as sb")
      .innerJoin("body as b", "b.id", "sb.body_id")
      .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
      .select(["j.id", "j.name"])
      .distinct()
      .orderBy("j.name")
      .execute(),
  ]);
  return { plugins: plugins.map((p) => p.plugin_id), places };
}

/**
 * The places each source's bodies belong to.
 * @param db The database.
 * @param ids The sources on the page.
 * @returns Places by source.
 */
export async function placesBySource(
  db: Db,
  ids: string[],
): Promise<Map<string, SourceListRow["places"]>> {
  const places = new Map<string, SourceListRow["places"]>();
  if (ids.length === 0) return places;
  const rows = await db
    .selectFrom("source_body as sb")
    .innerJoin("body as b", "b.id", "sb.body_id")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select(["sb.source_id", "j.id", "j.name"])
    .where("sb.source_id", "in", ids)
    .distinct()
    .orderBy("j.name")
    .execute();
  for (const { source_id, id, name } of rows) {
    places.set(source_id, [...(places.get(source_id) ?? []), { id, name }]);
  }
  return places;
}

/**
 * The earliest and latest meeting each source imported.
 * @param db The database.
 * @param ids The sources on the page.
 * @returns Coverage by source.
 */
export async function coverageBySource(
  db: Db,
  ids: string[],
): Promise<Map<string, NonNullable<SourceListRow["coverage"]>>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .selectFrom("meeting")
    .select((eb) => [
      "source_id",
      eb.fn.min("start_at").as("earliest"),
      eb.fn.max("start_at").as("latest"),
      eb.fn.countAll<number>().as("meetings"),
    ])
    .where("source_id", "in", ids)
    .groupBy("source_id")
    .execute();
  return new Map(
    rows.flatMap((r) =>
      r.source_id && r.earliest && r.latest
        ? [
            [
              r.source_id,
              {
                earliest: r.earliest,
                latest: r.latest,
                meetings: Number(r.meetings),
              },
            ] as const,
          ]
        : [],
    ),
  );
}

/**
 * Each source's backfill under way or paused.
 * @param db The database.
 * @param ids The sources on the page.
 * @returns Backfills by source.
 */
export async function backfillsBySource(
  db: Db,
  ids: string[],
): Promise<Map<string, NonNullable<SourceListRow["backfill"]>>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .selectFrom("source_backfill")
    .select(["source_id", "status", "range_from", "range_to", "cursor"])
    .where("source_id", "in", ids)
    .where("status", "in", ["active", "paused"])
    .orderBy("created_at")
    .execute();
  return new Map(
    rows.map((r) => [
      r.source_id,
      { status: r.status, progress: backfillProgress(r) },
    ]),
  );
}

/**
 * Adds each row's places, coverage and backfill.
 * @param db The database.
 * @param rows One page of sources.
 * @returns The list's rows.
 */
export async function withDetails(
  db: Db,
  rows: readonly SourcePageRow[],
): Promise<SourceListRow[]> {
  const ids = rows.map((r) => r.id);
  const [places, coverage, backfills] = await Promise.all([
    placesBySource(db, ids),
    coverageBySource(db, ids),
    backfillsBySource(db, ids),
  ]);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    pluginId: r.pluginId,
    enabled: r.enabled === 1,
    places: places.get(r.id) ?? [],
    lastSuccessAt: r.lastSuccessAt,
    lastRun:
      r.runId && r.runStatus && r.runStartedAt
        ? { id: r.runId, status: r.runStatus, startedAt: r.runStartedAt }
        : null,
    failing: r.runStatus === "failed" || r.runStatus === "partial",
    alert:
      r.alertKind && r.alertOpenedAt
        ? { kind: r.alertKind, openedAt: r.alertOpenedAt }
        : null,
    coverage: coverage.get(r.id) ?? null,
    backfill: backfills.get(r.id) ?? null,
  }));
}
