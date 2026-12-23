import { sql } from "kysely";

import type { Actor } from "./audit.ts";
import { trackingFor } from "./directory.ts";
import type { Db } from "./index.ts";
import { newTypeId } from "./typeid.ts";

/**
 * Distinguish coverage requests from free-text place proposals.
 * @param proposal Kind and target.
 * @param proposal.kind Proposal category.
 * @param proposal.targetId Reviewed target.
 * @returns Whether this is a tracking request.
 */
export function isTrackingRequest(proposal: {
  kind: string;
  targetId: string;
}): boolean {
  return proposal.kind === "place" && /^census_\d{6}$/u.test(proposal.targetId);
}

export interface TrackingInput {
  userId: string;
  census: string;
  body: string;
  website: string;
  note: string;
  now: string;
  dailyLimit: number;
}

/**
 * The listing, daily limit and duplicate check are part of a single write.
 * Names and state come from the directory. Requests go through the normal
 * place review queue and never write to a body, source or import table.
 * @param db Database.
 * @param input Validated request fields and the authenticated reader.
 * @returns True when a new request was recorded.
 */
export async function requestTracking(
  db: Db,
  input: TrackingInput,
): Promise<boolean> {
  const since = new Date(Date.parse(input.now) - 86_400_000).toISOString();
  const result = await sql<{ id: string }>`
    INSERT INTO proposal (id,kind,target_id,changes,reason,evidence_url,proposed_by,created_at)
    SELECT ${newTypeId("proposal")},'place','census_' || census_id,
      json_object('censusId',census_id,'body',${input.body},'name',name,'state',upper(state)),
      ${input.note || "Please track this public body."},${input.website || null},${input.userId},${input.now}
    FROM jurisdiction_directory
    WHERE census_id=${input.census} AND active=1 AND retired=0 AND NOT ${trackingFor("jurisdiction_id")}
      AND (SELECT count(*) FROM proposal WHERE proposed_by=${input.userId} AND created_at>=${since}
        AND (kind='report' OR target_id GLOB 'census_*')) < ${input.dailyLimit}
    ON CONFLICT DO NOTHING RETURNING id
  `.execute(db);
  return result.rows.length > 0;
}

/**
 * Decide open requests for one government in a single update, including
 * those being handled as part of the place setup batch.
 * @param db Database.
 * @param targetId A Census listing target.
 * @param decision Review status, note, admin and time.
 * @param decision.status Request outcome.
 * @param decision.note Message visible on the account page.
 * @param decision.actor Reviewing admin.
 * @param decision.now Review timestamp.
 * @param decision.ids Only the requests shown to this reviewer.
 * @returns Statements to apply together, with one audit record per decision.
 */
export function buildTrackingDecision(
  db: Db,
  targetId: string,
  decision: {
    status: "rejected" | "closed" | "approved";
    ids: string[];
    actor: Actor;
    note: string | null;
    now: string;
  },
) {
  return [
    db
      .updateTable("proposal")
      .set({
        status: decision.status,
        reviewed_by: decision.actor.id,
        reviewed_at: decision.now,
        review_note: decision.note,
      })
      .where("kind", "=", "place")
      .where("target_id", "=", targetId)
      .where("status", "=", "pending")
      .where(
        "id",
        "in",
        sql<string>`(SELECT value FROM json_each(${JSON.stringify(decision.ids)}))`,
      )
      .compile(),
  ];
}
