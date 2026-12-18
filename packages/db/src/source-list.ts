/**
 * The admin sources list (issue #144): searched, filtered and paged in the
 * database, so it stays quick with thousands of sources. Details such as
 * coverage and backfill progress are read for one page at a time.
 */
import type { ExpressionBuilder, SelectQueryBuilder } from "kysely";

import type { Db } from "./index.ts";
import type {
  BackfillStatus,
  ImportStatus,
  SourceAlertKind,
} from "./schema-imports.ts";
import type { Database } from "./schema.ts";
import { listChoices, withDetails } from "./source-list-details.ts";

/** How a source is doing, for filtering the list. */
export type SourceHealthFilter =
  | "failing"
  | "alert"
  | "off"
  | "never"
  | "healthy";

/** Every health filter, in the order the list offers them. */
export const SOURCE_HEALTH_FILTERS: readonly SourceHealthFilter[] = [
  "failing",
  "alert",
  "off",
  "never",
  "healthy",
];

/** What to list. Empty fields don't filter. */
export interface SourceListFilter {
  /** Part of the source's name. */
  q?: string;
  pluginId?: string;
  /** A jurisdiction one of its bodies belongs to. */
  placeId?: string;
  health?: SourceHealthFilter;
  page?: number;
  pageSize?: number;
}

/** One row of the sources list. */
export interface SourceListRow {
  id: string;
  name: string;
  pluginId: string;
  enabled: boolean;
  places: { id: string; name: string }[];
  lastSuccessAt: string | null;
  lastRun: { id: string; status: ImportStatus; startedAt: string } | null;
  /** Whether its last run failed or partly failed. */
  failing: boolean;
  alert: { kind: SourceAlertKind; openedAt: string } | null;
  /** The earliest and latest meeting it imported, and how many. */
  coverage: { earliest: string; latest: string; meetings: number } | null;
  /** Its backfill under way or paused, if any. */
  backfill: { status: BackfillStatus; progress: number } | null;
}

/** One page of the sources list, with what the filters can choose from. */
export interface SourceListPage {
  rows: SourceListRow[];
  total: number;
  page: number;
  pageSize: number;
  plugins: string[];
  places: { id: string; name: string }[];
  /** Sources needing attention, across every page. */
  counts: { failing: number; alert: number; off: number };
}

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

type SourceQuery<O> = SelectQueryBuilder<
  Database & {
    s: Database["source"];
    r: Database["import_run"];
    a: Database["source_alert"];
  },
  "s" | "r" | "a",
  O
>;

type SourceEb = ExpressionBuilder<
  Database & {
    s: Database["source"];
    r: Database["import_run"];
    a: Database["source_alert"];
  },
  "s" | "r" | "a"
>;

/**
 * The sources joined with their last run and open alert.
 * @param db The database.
 * @returns The base query.
 */
function baseQuery(db: Db): SourceQuery<object> {
  return db
    .selectFrom("source as s")
    .leftJoin("import_run as r", "r.id", "s.last_run_id")
    .leftJoin("source_alert as a", (join) =>
      join.onRef("a.source_id", "=", "s.id").on("a.resolved_at", "is", null),
    ) as unknown as SourceQuery<object>;
}

/**
 * The condition for one health filter.
 * @param eb The expression builder.
 * @param health The filter.
 * @returns The condition.
 */
function healthCondition(eb: SourceEb, health: SourceHealthFilter) {
  switch (health) {
    case "failing": {
      return eb("r.status", "in", ["failed", "partial"]);
    }
    case "alert": {
      return eb("a.id", "is not", null);
    }
    case "off": {
      return eb("s.enabled", "=", 0);
    }
    case "never": {
      return eb("s.last_run_id", "is", null);
    }
    case "healthy": {
      return eb.and([eb("r.status", "=", "succeeded"), eb("a.id", "is", null)]);
    }
  }
}

/**
 * Applies the filters.
 * @param query The base query.
 * @param filter The filters.
 * @returns The filtered query.
 */
function applyFilter<O>(
  query: SourceQuery<O>,
  filter: SourceListFilter,
): SourceQuery<O> {
  let q = query;
  const text = filter.q?.trim().toLowerCase();
  if (text) {
    q = q.where((eb) =>
      eb(eb.fn("instr", [eb.fn("lower", ["s.name"]), eb.val(text)]), ">", 0),
    );
  }
  if (filter.pluginId) q = q.where("s.plugin_id", "=", filter.pluginId);
  if (filter.placeId) {
    const placeId = filter.placeId;
    q = q.where((eb) =>
      eb.exists(
        eb
          .selectFrom("source_body as sb")
          .innerJoin("body as b", "b.id", "sb.body_id")
          .select("sb.source_id")
          .whereRef("sb.source_id", "=", "s.id")
          .where("b.jurisdiction_id", "=", placeId),
      ),
    );
  }
  const health = filter.health;
  if (health) q = q.where((eb) => healthCondition(eb, health));
  return q;
}

/**
 * Selects one page of the filtered sources, failing ones first.
 * @param filtered The filtered query.
 * @param page The page, from 1.
 * @param pageSize Rows on a page.
 * @returns The page's rows.
 */
async function selectPage(
  filtered: SourceQuery<object>,
  page: number,
  pageSize: number,
) {
  return await filtered
    .select([
      "s.id",
      "s.name",
      "s.plugin_id as pluginId",
      "s.enabled",
      "s.last_success_at as lastSuccessAt",
      "r.id as runId",
      "r.status as runStatus",
      "r.started_at as runStartedAt",
      "a.kind as alertKind",
      "a.opened_at as alertOpenedAt",
    ])
    .orderBy((eb) =>
      eb
        .case()
        .when("r.status", "in", ["failed", "partial"])
        .then(0)
        .else(1)
        .end(),
    )
    .orderBy("s.name")
    .orderBy("s.id")
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .execute();
}

/**
 * Lists one page of sources, failing ones first, then by name.
 * @param db The database.
 * @param filter What to list.
 * @returns The page.
 */
export async function listSourcePage(
  db: Db,
  filter: SourceListFilter = {},
): Promise<SourceListPage> {
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Math.floor(filter.pageSize ?? DEFAULT_PAGE_SIZE)),
  );
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const filtered = applyFilter(baseQuery(db), filter);
  const [total, rows, choices, counts] = await Promise.all([
    filtered
      .select((eb) => eb.fn.countAll<number>().as("n"))
      .executeTakeFirstOrThrow(),
    selectPage(filtered, page, pageSize),
    listChoices(db),
    countAttention(db),
  ]);
  return {
    rows: await withDetails(db, rows),
    total: Number(total.n),
    page,
    pageSize,
    ...choices,
    counts,
  };
}

/**
 * Counts the sources needing attention.
 * @param db The database.
 * @returns Failing, alerting and turned-off sources.
 */
async function countAttention(db: Db): Promise<SourceListPage["counts"]> {
  const row = await baseQuery(db)
    .select((eb) => [
      eb.fn
        .sum<number>(
          eb
            .case()
            .when("r.status", "in", ["failed", "partial"])
            .then(1)
            .else(0)
            .end(),
        )
        .as("failing"),
      eb.fn
        .sum<number>(
          eb.case().when("a.id", "is not", null).then(1).else(0).end(),
        )
        .as("alert"),
      eb.fn
        .sum<number>(eb.case().when("s.enabled", "=", 0).then(1).else(0).end())
        .as("off"),
    ])
    .executeTakeFirstOrThrow();
  return {
    failing: Number(row.failing ?? 0),
    alert: Number(row.alert ?? 0),
    off: Number(row.off ?? 0),
  };
}
