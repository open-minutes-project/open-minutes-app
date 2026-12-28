import { gunzipSync } from "node:zlib";

import { states } from "../../packages/legal/src/states.ts";

const postal = new Map(states.map((s) => [s.fips, s.code]));

interface Snapshot {
  /** Five-digit county code and name. */
  counties: [string, string][];
  /** ZIP, five-digit county code and share. */
  rows: [string, string, number][];
}

/**
 * Writes a county's key columns.
 * @param code Five digits, the first two the state's.
 * @returns SQL literals for the state and the county within it.
 */
function countyKey(code: string): string {
  const state = postal.get(code.slice(0, 2));
  if (!state || !/^\d{5}$/u.test(code))
    throw new Error(`Invalid county ${code}`);
  return `'${state}','${code.slice(2)}'`;
}

/**
 * Splits an insert so each statement stays under D1's size limit.
 * @param into The table and its columns.
 * @param values One parenthesized list per row.
 * @returns The statements.
 */
function inserts(into: string, values: string[]): string[] {
  const sql: string[] = [];
  for (let i = 0; i < values.length; i += 1000) {
    sql.push(
      `INSERT INTO ${into} VALUES ${values.slice(i, i + 1000).join(",\n")};`,
    );
  }
  return sql;
}

/**
 * Emits the statements that replace every ZIP code's counties.
 * @param snapshot Compressed output from prepare_zips.py.
 * @returns SQL for the whole snapshot.
 */
export function zipCountySql(snapshot: Buffer): string {
  const { counties, rows } = JSON.parse(
    gunzipSync(snapshot).toString(),
  ) as Snapshot;
  if (counties.length < 3000 || rows.length < 46_000)
    throw new Error("Incomplete ZIP code listing");
  const listed = new Set(counties.map(([code]) => code));
  return [
    "DELETE FROM zip_county;",
    "DELETE FROM county;",
    ...inserts(
      "county(state,county_fips,name)",
      counties.map(
        ([code, name]) =>
          `(${countyKey(code)},'${name.replaceAll("'", "''")}')`,
      ),
    ),
    ...inserts(
      "zip_county(zip,state,county_fips,share)",
      rows.map(([zip, code, share]) => {
        if (!/^\d{5}$/u.test(zip) || !listed.has(code) || !(share >= 0))
          throw new Error(`Invalid ZIP row ${zip}`);
        return `('${zip}',${countyKey(code)},${share})`;
      }),
    ),
  ].join("\n");
}
