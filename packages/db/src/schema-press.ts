/**
 * Kysely table types for press coverage (migration 0013). Part of
 * `schema.ts`, split for length.
 */
import type { Generated } from "kysely";

/** One news article, linked to and never copied. */
export interface PressItemTable {
  id: string;
  url: string;
  headline: string;
  outlet: string;
  author: string | null;
  /** `YYYY-MM-DD`. */
  published_on: string;
  /** A copy in an archive, such as the Internet Archive. */
  archive_url: string | null;
  /** The admin (`auth_user.id`) who added it. */
  added_by: string;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}

/** Connects a press item to exactly one meeting, agenda item, body or person. */
export interface PressLinkTable {
  id: string;
  press_item_id: string;
  meeting_id: string | null;
  agenda_item_id: string | null;
  body_id: string | null;
  person_id: string | null;
  /** The admin (`auth_user.id`) who added the link. */
  added_by: string;
  added_at: Generated<string>;
}
