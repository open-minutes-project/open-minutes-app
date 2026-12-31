import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";

import { ACCOUNT_DATA } from "./account-data.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;

/** Every column in the migrated schema, as `table.column`. */
let columns: string[] = [];
/** Those with a foreign key to `auth_user`. */
let references: string[] = [];

/** How a column that holds an account's ID is usually named. */
const LOOKS_LIKE_ACCOUNT = /[._](?:user|account|actor|setter)_id$|_by$/u;

/** Columns named like an account's ID that hold something else. */
const NOT_ACCOUNTS = new Set([
  // The list of deleted accounts, which has to outlive them.
  "account_deletion.account_id",
  // Better Auth's name for the ID at another sign-in service.
  "auth_account.account_id",
  // A law's citation, and "user" or "plugin".
  "legal_authority.amended_by",
  "field_provenance.set_by",
]);

const names = (noForeignKey: boolean) =>
  ACCOUNT_DATA.filter((d) => (d.noForeignKey ?? false) === noForeignKey).map(
    (d) => `${d.table}.${d.column}`,
  );

beforeAll(async () => {
  testDb = await createTestDatabase();
  const tables = await sql<{ name: string }>`
    SELECT name FROM sqlite_master WHERE type = 'table'
      AND (name NOT LIKE '%\\_search%' ESCAPE '\\' OR name = 'saved_search') AND name NOT LIKE 'search\\_index%' ESCAPE '\\'
      AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'
  `.execute(testDb.db);
  const found = await Promise.all(
    tables.rows.map(async ({ name }) => {
      const [info, keys] = await Promise.all([
        sql<{
          name: string;
        }>`SELECT name FROM pragma_table_info(${name})`.execute(testDb.db),
        sql<{
          from: string;
          table: string;
        }>`SELECT "from", "table" FROM pragma_foreign_key_list(${name})`.execute(
          testDb.db,
        ),
      ]);
      return {
        columns: info.rows.map((c) => `${name}.${c.name}`),
        references: keys.rows
          .filter((k) => k.table === "auth_user")
          .map((k) => `${name}.${k.from}`),
      };
    }),
  );
  columns = found.flatMap((f) => f.columns);
  references = found.flatMap((f) => f.references);
});

afterAll(async () => {
  await testDb.dispose();
});

test("every table that refers to an account is in the inventory", () => {
  expect(references.length).toBeGreaterThan(10);
  // Missing one? Add it to ACCOUNT_DATA, saying what deleting and exporting
  // an account do with it.
  expect(names(false).toSorted()).toEqual(references.toSorted());
});

test("so is every column that holds an account's ID without a foreign key", () => {
  const known = new Set([...names(false), ...names(true), ...NOT_ACCOUNTS]);
  const unknown = columns
    .filter((c) => LOOKS_LIKE_ACCOUNT.test(c))
    .filter((c) => !known.has(c));
  expect(unknown).toEqual([]);
  for (const name of names(true)) expect(columns).toContain(name);
});
