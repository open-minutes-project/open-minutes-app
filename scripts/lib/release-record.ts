/**
 * The record of what a deploy put live, and how to compare it with what's
 * live now (docs/deployment.md). Holds no account, database or tunnel IDs.
 */
import type { Manifest } from "./release.ts";
import { wrangler } from "./wrangler.ts";

/** Where the deploy writes its record. Gitignored. */
export const RECORD_FILE = "release/record.json";

/** A plugin as it runs: built in, or replaced by a version uploaded since. */
export interface EffectivePlugin {
  version: string;
  from: "release" | "uploaded";
  /** SHA-256 of an uploaded version's code. */
  sha256?: string;
}

/** What went live. Holds no account, database or tunnel IDs. */
export interface ReleaseRecord extends Omit<Manifest, "files"> {
  at: string;
  /** Set when nothing was deployed. */
  rehearsal: boolean;
  /** The last migration before the deploy, and after. */
  migrations: { from: string | null; to: string | null };
  effectivePlugins: Record<string, EffectivePlugin>;
  /** Each Worker's version ID, by Worker name. */
  workers: Record<string, string>;
}

/**
 * Works out which version of each plugin runs: the one an admin uploaded and
 * activated, or else the one in the release.
 * @param builtIn The versions in the release.
 * @param uploaded The active uploaded versions.
 * @returns Versions by plugin ID.
 */
export function effectivePlugins(
  builtIn: Record<string, string>,
  uploaded: { plugin_id: string; version: string; sha256: string }[],
): Record<string, EffectivePlugin> {
  return {
    ...Object.fromEntries(
      Object.entries(builtIn).map(([id, version]) => [
        id,
        { version, from: "release" as const },
      ]),
    ),
    ...Object.fromEntries(
      uploaded.map((u) => [
        u.plugin_id,
        { version: u.version, from: "uploaded" as const, sha256: u.sha256 },
      ]),
    ),
  };
}

/**
 * Reads the Workers' new version IDs from the file wrangler reports to.
 * @param text The file: one JSON object a line.
 * @returns Version IDs by Worker name, leaving out everything else.
 */
export function deployedVersions(text: string): Record<string, string> {
  const entries = text
    .split("\n")
    .filter(Boolean)
    .map(
      (line) =>
        JSON.parse(line) as {
          type: string;
          worker_name?: string;
          version_id?: string;
        },
    );
  return Object.fromEntries(
    entries.flatMap((e) =>
      e.type === "deploy" && e.worker_name && e.version_id
        ? [[e.worker_name, e.version_id]]
        : [],
    ),
  );
}

/** What's live now, to compare with a record. */
export type LiveState = Pick<ReleaseRecord, "effectivePlugins"> & {
  migration: string | null;
  /** The version IDs taking traffic, by Worker name. */
  workers: Record<string, string[]>;
};

/**
 * Says which version of a plugin runs.
 * @param plugin The plugin, if any.
 * @returns The version and where it came from.
 */
function describePlugin(plugin: EffectivePlugin | undefined): string {
  if (!plugin) return "nothing";
  const code = plugin.sha256 ? ` ${plugin.sha256.slice(0, 12)}` : "";
  return `${plugin.version} (${plugin.from}${code})`;
}

/**
 * Lists the plugins that run at another version than recorded.
 * @param recorded The record's plugins.
 * @param live The ones live now.
 * @returns Each difference.
 */
function comparePlugins(
  recorded: ReleaseRecord["effectivePlugins"],
  live: ReleaseRecord["effectivePlugins"],
): string[] {
  const ids = new Set([...Object.keys(recorded), ...Object.keys(live)]);
  return [...ids].flatMap((id) => {
    const was = describePlugin(recorded[id]);
    const is = describePlugin(live[id]);
    return was === is ? [] : [`plugin ${id}: recorded ${was}, live ${is}`];
  });
}

/**
 * Lists how what's live differs from a release record.
 * @param record The record.
 * @param live What's live.
 * @returns Each difference; empty when they match.
 */
export function compareRecord(
  record: ReleaseRecord,
  live: LiveState,
): string[] {
  const names = new Set([
    ...Object.keys(record.workers),
    ...Object.keys(live.workers),
  ]);
  const workers = [...names]
    .filter((name) => live.workers[name]?.join() !== record.workers[name])
    .map(
      (name) =>
        `${name}: recorded ${record.workers[name] ?? "nothing"}, live ${live.workers[name]?.join(" and ") || "nothing"}`,
    );
  const migration =
    live.migration === record.migrations.to
      ? []
      : [`migration: recorded ${record.migrations.to}, live ${live.migration}`];
  return [
    ...workers,
    ...migration,
    ...comparePlugins(record.effectivePlugins, live.effectivePlugins),
  ];
}

/**
 * Reads rows from the production database.
 * @param config The deploy config, with the database's ID.
 * @param sql A SELECT.
 * @returns The rows.
 */
function query<Row>(config: string, sql: string): Row[] {
  const output = wrangler(
    [
      "d1",
      "execute",
      "DB",
      "--remote",
      "--json",
      "--config",
      config,
      "--command",
      sql,
    ],
    { capture: true },
  );
  return (JSON.parse(output) as { results: Row[] }[])[0]?.results ?? [];
}

/**
 * The last migration the production database has.
 * @param config The deploy config.
 * @returns Its file name; null before the first.
 */
export function lastMigration(config: string): string | null {
  const [table] = query(
    config,
    "SELECT name FROM sqlite_master WHERE name = 'd1_migrations'",
  );
  if (!table) return null;
  const [row] = query<{ name: string }>(
    config,
    "SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1",
  );
  return row?.name ?? null;
}

/**
 * The plugin versions admins uploaded and activated.
 * @param config The deploy config.
 * @returns Them, without their code.
 */
export function uploadedPlugins(
  config: string,
): { plugin_id: string; version: string; sha256: string }[] {
  return query(
    config,
    "SELECT plugin_id, version, sha256 FROM plugin_version WHERE status = 'active'",
  );
}

/**
 * The versions of a Worker taking traffic.
 * @param name The Worker.
 * @returns Their IDs.
 */
export function liveVersions(name: string): string[] {
  const status = JSON.parse(
    wrangler(["deployments", "status", "--json", "--name", name], {
      capture: true,
    }),
  ) as { versions: { version_id: string; percentage: number }[] };
  return status.versions
    .filter((v) => v.percentage > 0)
    .map((v) => v.version_id);
}
