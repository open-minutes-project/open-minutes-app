/** Taking out what someone wrote in a proposal. */
import type { CompiledQuery } from "kysely";

import type { Db } from "./index.ts";

/** Stands in for wording that was taken out; a reason can't be empty. */
export const REMOVED_WORDING = "(removed)";

/**
 * Builds the statement that takes the wording out of a rejected proposal,
 * for one that names a member of the public (ADR 0021).
 * @param db The database.
 * @param id The proposal.
 * @returns The statement; run it after the rejection.
 */
export function buildRemoveWording(db: Db, id: string): CompiledQuery {
  return db
    .updateTable("proposal")
    .set({
      changes: "{}",
      base: "{}",
      reason: REMOVED_WORDING,
      evidence_url: null,
    })
    .where("id", "=", id)
    .where("status", "=", "rejected")
    .compile();
}
