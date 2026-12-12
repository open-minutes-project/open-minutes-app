/**
 * Kysely table types for people and memberships (migration 0005). Part of
 * `schema.ts`, split for length.
 */
import type { Generated } from "kysely";

/** An individual who serves on, or appears before, a body. */
export interface PersonTable {
  id: string;
  name: string;
  sort_name: string | null;
  url: string | null;
  extras: Generated<string>;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}

/** A person's seat on a body for a span of time. */
export interface MembershipTable {
  id: string;
  person_id: string;
  body_id: string;
  role: string;
  on_behalf_of_id: string | null;
  /** ISO 8601 date, possibly partial. */
  start_date: string | null;
  /** Null while the seat is held. */
  end_date: string | null;
  extras: Generated<string>;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}
