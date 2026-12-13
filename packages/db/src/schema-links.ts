import type { Generated } from "kysely";

export type LinkStatus = "unchecked" | "ok" | "moved" | "broken";

/** The health of one published URL (#31), keyed by the URL. */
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
  /** A replacement found in the Internet Archive. */
  archive_url: string | null;
  archive_checked_at: string | null;
  created_at: Generated<string>;
}
