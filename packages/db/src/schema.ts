/**
 * Kysely table types. Keep in step with the SQL files in `migrations/`: each
 * migration that changes a table updates its interface here.
 */
export interface AppMetaTable {
  key: string;
  value: string;
}

export interface Database {
  app_meta: AppMetaTable;
}
