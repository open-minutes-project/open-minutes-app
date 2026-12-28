import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";

import { expect, test } from "vitest";

import sources from "../../packages/db/data/sources.json" with { type: "json" };
import { directorySql, listedWebsite } from "./directory.ts";

test("rejects incomplete releases before executing any statements", () => {
  const snapshot = gzipSync(JSON.stringify({ year: 2026, rows: [] }));
  expect(() => directorySql(snapshot, "bad")).toThrow("Incomplete");
});

test("only complete web addresses can be listed", () => {
  expect(listedWebsite("HTTPS://EXAMPLE.ORG/Board")).toBe(
    "https://example.org/Board",
  );
  for (const invalid of [
    null,
    "bad",
    "https://bad",
    "https://a@b.com",
    "https://a.com/test test",
    "data:,broken",
    "javascript:alert(1)",
  ]) {
    expect(listedWebsite(invalid)).toBeNull();
  }
});

test("a full refresh preserves reviewed links, local edits and internal IDs, and retires missing units", () => {
  const db = new DatabaseSync(":memory:");
  try {
    loadRelease(db);
    const row = (query: string) => db.prepare(query).get();
    expect(
      row(`SELECT count(*) AS total, sum(active) AS active, count(DISTINCT state) AS states
        FROM jurisdiction_directory WHERE retired=0`),
    ).toEqual({
      total: sources.governments.total,
      active: sources.governments.active,
      states: 51,
    });
    expect(
      row(
        "SELECT id,name,jurisdiction_id FROM jurisdiction_directory WHERE census_id='186236'",
      ),
    ).toEqual({
      id: 42,
      name: "CITY OF KANSAS CITY",
      jurisdiction_id: "local",
    });
    expect(row("SELECT name FROM jurisdiction WHERE id='local'")).toEqual({
      name: "Edited name",
    });
    expect(
      row("SELECT retired FROM jurisdiction_directory WHERE id=43"),
    ).toEqual({ retired: 1 });
    expect(
      row(
        `SELECT count(*) AS n FROM directory_search WHERE directory_search MATCH 'kansas' AND rowid=42`,
      ),
    ).toEqual({ n: 1 });
    expect(() =>
      db.exec(
        "UPDATE jurisdiction_directory SET jurisdiction_id='other' WHERE id=42",
      ),
    ).toThrow("already has a place");
    expect(
      row("SELECT value FROM app_meta WHERE key='directory_version'"),
    ).toEqual({ value: "new" });
  } finally {
    db.close();
  }
}, 60_000);

/**
 * Apply a real release over two old rows.
 * @param db Test database.
 */
function loadRelease(db: DatabaseSync): void {
  db.exec(`
      CREATE TABLE app_meta(key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE jurisdiction(id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE proposal(proposed_by TEXT, target_id TEXT, kind TEXT, status TEXT);
      INSERT INTO jurisdiction VALUES('local','Edited name'),('other','Unrelated place');`);
  db.exec(
    readFileSync(
      new URL(
        "../../packages/db/migrations/20261223020942_national_directory.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  db.exec(
    readFileSync(
      new URL(
        "../../packages/db/migrations/20261228185948_directory_population.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  db.exec(`INSERT INTO jurisdiction_directory
    (id,census_id,name,state,kind,active,words,release,jurisdiction_id)
    VALUES(42,'186236','Former name','mo','city',1,'former name',2025,'local'),
      (43,'999999','Former unit','mo','city',1,'former unit',2025,NULL);`);
  const snapshot = readFileSync(
    new URL("../../packages/db/data/governments.json.gz", import.meta.url),
  );
  const release = directorySql(snapshot, "new");
  expect(
    release.split(";\n").every((sql) => Buffer.byteLength(sql) < 100000),
  ).toBe(true);
  db.exec(release);
}
