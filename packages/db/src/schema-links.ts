import type { Generated } from "kysely";

export type LinkStatus = "unchecked" | "ok" | "moved" | "broken";

/** The health of one published URL, keyed by the URL. */
export interface LinkCheckTable {
  url: string;
  status: Generated<LinkStatus>;
  /** The last check's HTTP status; null after a network error. */
  http_status: number | null;
  /** Where a moved link ends up. */
  final_url: string | null;
  /** What the last check found. */
  detail: string | null;
  /** Failed checks in a row; broken after two. */
  failures: Generated<number>;
  checked_at: string | null;
  last_ok_at: string | null;
  /** The Internet Archive's copy, linked beside the publisher's. */
  archive_url: string | null;
  archive_checked_at: string | null;
  /** When the Wayback Machine was last asked to save it (migration 20261214030955). */
  archive_requested_at: string | null;
  /** Why the last save request was refused, if it was (migration 20261214080236). */
  archive_save_error: string | null;
  /** Set when a reader reported the link, until it's checked (ADR 0028). */
  requested_at: Generated<string | null>;
  created_at: Generated<string>;
}
