import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

import { directoryWords } from "../../packages/db/src/directory-text.ts";
import { states } from "../../packages/legal/src/states.ts";
import { deployConfig, wrangler } from "./wrangler.ts";
import { zipCountySql } from "./zip-counties.ts";

// Verified against the original seeds, never inferred from a shared division.
// The county's housing authority, parks, water and the two renewal agencies
// have no independent listing. The finder includes them from our own records.
const links = {
  "173621": "jurisdiction_01ma7gabc6fca9y7cxjmc04cwg",
  "173685": "jurisdiction_01ma7gabcaepp9kgaxr9zbyg1q",
  "173610": "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe",
  "133206": "jurisdiction_01m9nvzyrnf25txmrzxhw4x8wk",
  "210852": "jurisdiction_01m9nvzyrnf25txmsddt6hycpa",
  "182453": "jurisdiction_01ma6fkvcjfddsa66mp89b6372",
  "111827": "jurisdiction_01ma6fkvcqf4stjpmn9e4495y7",
  "155003": "jurisdiction_01ma6styzeehfv6w85e7ss6e5t",
  "193958": "jurisdiction_01ma6t1z2dedsrbesq622gdncd",
  "173633": "jurisdiction_01ma6t1z2hegvab47czzmj64r1",
  "176816": "jurisdiction_01ma6t1z2hfcas36bvp1et23kb",
  "211254": "jurisdiction_01ma7gfmt9fs78z0qcfrbwxk6k",
};

const postal = new Map(states.map((s) => [s.fips, s.code]));
const fields = [
  "name",
  "kind",
  "state",
  "county_area",
  "county_fips",
  "place_fips",
  "function_name",
  "website",
  "active",
  "parent_id",
  "parent_name",
  "population",
  "enrollment",
  "words",
  "release",
];

type Unit = [
  string,
  string,
  string,
  string,
  string | null,
  string | null,
  string | null,
  string | null,
  string | null,
  number,
  string | null,
  string | null,
  number | null,
  number | null,
];

/**
 * Only keep complete web links. Census URLs are self-reported.
 * @param value The supplied value.
 * @returns A normalized URL or null.
 */
export function listedWebsite(value: string | null): string | null {
  if (!value || !/^https?:\/\//iu.test(value) || /\s/u.test(value)) return null;
  const url = URL.parse(value);
  return url && url.hostname.includes(".") && !url.username && !url.password
    ? url.href
    : null;
}

/**
 * Encodes one scalar in the offline SQL file. Never used for web inputs.
 * @param value Data from the release.
 * @returns A SQL literal.
 */
function literal(value: string | null | number): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * Maps a Census row to SQLite, using geographic state rather than mailing state.
 * @param row Original row in prepare.py order.
 * @param year Release year.
 * @returns Values in database order.
 */
function values(row: Unit, year: number): string {
  const [
    id,
    name,
    kind,
    fips,
    area,
    county,
    place,
    activity,
    website,
    active,
    parent,
    parentName,
    population,
    enrollment,
  ] = row;
  const state = postal.get(fips);
  if (!state || !name || !/^\d{6}$/u.test(id))
    throw new Error(`Invalid Census row ${id}`);
  return `(${[id, name, kind, state, area, county, place, activity, listedWebsite(website), active, parent, parentName, population, enrollment, directoryWords(name), year].map((item) => literal(item)).join(",")})`;
}

/**
 * Emits bounded statements for D1's transactional file import. Retain local
 * IDs and reviewed links even when a government retires or changes its name.
 * @param snapshot Compressed output from prepare.py.
 * @param version Import marker stored only after the index has been rebuilt.
 * @returns SQL for one complete release.
 */
export function directorySql(snapshot: Buffer, version: string): string {
  const { year, rows } = JSON.parse(gunzipSync(snapshot).toString()) as {
    year: number;
    rows: Unit[];
  };
  const ids = new Set(rows.map(([id]) => id));
  if (
    !Number.isInteger(year) ||
    rows.length < 90_000 ||
    ids.size !== rows.length ||
    new Set(rows.map((r) => r[3])).size !== states.length
  )
    throw new Error("Incomplete government listing");
  const sql = ["UPDATE jurisdiction_directory SET retired = 1;"];
  const updates = fields.map((key) => `${key}=excluded.${key}`).join(",");
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows
      .slice(i, i + 100)
      .map((row) => values(row, year))
      .join(",\n");
    sql.push(
      `INSERT INTO jurisdiction_directory(census_id,${fields.join(",")}) VALUES ${batch} ON CONFLICT(census_id) DO UPDATE SET retired=0,${updates};`,
    );
  }
  for (const [id, jurisdiction] of Object.entries(links)) {
    sql.push(
      `UPDATE jurisdiction_directory SET jurisdiction_id='${jurisdiction}' WHERE census_id='${id}' AND jurisdiction_id IS NULL AND EXISTS (SELECT 1 FROM jurisdiction WHERE id='${jurisdiction}');`,
    );
  }
  sql.push(
    "INSERT INTO directory_search(directory_search) VALUES('rebuild');",
    `INSERT OR REPLACE INTO app_meta(key,value) VALUES('directory_version',${literal(version)}),('directory_release','${year}');`,
  );
  return sql.join("\n");
}

interface DirectoryStatus {
  version: string | null;
  marker: string | null;
  year: number | null;
  total: number;
  active: number;
  states: number;
  zips: number;
  sources: string;
}

/**
 * Read one compact result for the import check and the Actions job summary.
 * @param args Wrangler arguments for the selected D1.
 * @returns Current release, totals and enabled flags keyed by source.
 */
function status(args: string[]): DirectoryStatus {
  const command = `SELECT
    (SELECT value FROM app_meta WHERE key='directory_version') AS version,
    (SELECT value FROM app_meta WHERE key='directory_release') AS marker,
    (SELECT group_concat(id || '=' || enabled, ',' ORDER BY id) FROM source) AS sources,
    (SELECT count(DISTINCT zip) FROM zip_county) AS zips,
    max(release) AS year, count(*) AS total, sum(active) AS active, count(DISTINCT state) AS states
    FROM jurisdiction_directory WHERE retired=0`;
  const result = wrangler([...args, "--json", "--command", command], {
    capture: true,
  });
  const records = JSON.parse(result) as { results: DirectoryStatus[] }[];
  return records[0]!.results[0]!;
}

/**
 * Check the release and log only aggregate public figures in Actions.
 * @param before Prior state.
 * @param after Result of the import.
 * @param version Expected revision.
 * @param remote Whether the deploy ran this command.
 */
function report(
  before: DirectoryStatus,
  after: DirectoryStatus,
  version: string,
  remote: boolean,
): void {
  if (
    after.version !== version ||
    after.marker !== String(after.year) ||
    after.total < 90000 ||
    after.states !== states.length ||
    after.zips < 33000 ||
    after.sources !== before.sources
  )
    throw new Error(
      "Directory import did not pass the coverage and source checks",
    );
  const summary = [
    `### National directory · ${remote ? "Deployment" : "Browser tests"}`,
    "",
    `Census ${after.year} · ${after.total} listings in all 50 states and DC · ${after.active} active · ${after.total - after.active} dormant · ${after.zips} ZIP codes`,
    "",
    `Snapshot \`${version.slice(0, 12)}\` ${before === after ? "already loaded" : "loaded"}. Source IDs and scheduling flags unchanged.`,
    "",
  ].join("\n");
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}

/**
 * Loads the pinned snapshots once per database, only after migrations.
 * @param remote Use the resolved production configuration from deploy.ts.
 * @returns Nothing.
 */
export function loadDirectory(remote: boolean): void {
  const data = join(import.meta.dirname, "../../packages/db/data");
  const snapshot = readFileSync(join(data, "governments.json.gz"));
  const zips = readFileSync(join(data, "zip-counties.json.gz"));
  // Refresh when either the release or the loader's linking/normalization changes.
  const version = createHash("sha256")
    .update(snapshot)
    .update(zips)
    .update(readFileSync(import.meta.filename))
    .update(readFileSync(join(import.meta.dirname, "zip-counties.ts")))
    .update(
      readFileSync(
        join(import.meta.dirname, "../../packages/db/src/directory-text.ts"),
      ),
    )
    .digest("hex");
  const flags = remote ? ["--remote", "--config", deployConfig] : ["--local"];
  const args = ["d1", "execute", "DB", ...flags];
  const before = status(args);
  if (before.version === version && before.marker === String(before.year))
    return report(before, before, version, remote);
  const file = join(import.meta.dirname, `directory-${process.pid}.sql`);
  try {
    // The version is stored last, so a partial load is tried again.
    writeFileSync(
      file,
      `${zipCountySql(zips)}\n${directorySql(snapshot, version)}`,
    );
    wrangler([...args, "--yes", "--file", file], { capture: true });
    report(before, status(args), version, remote);
  } finally {
    rmSync(file, { force: true });
  }
}
