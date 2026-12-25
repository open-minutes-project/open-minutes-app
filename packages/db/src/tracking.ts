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
  const result = await sql<{ id: string }>`
    INSERT INTO proposal (id,kind,target_id,changes,reason,evidence_url,proposed_by,created_at)
    SELECT ${newTypeId("proposal")},'place','census_' || census_id,
      json_object('censusId',census_id,'body',${input.body},'name',name,'state',upper(state)),
      ${input.note || "Please track this public body."},${input.website || null},${input.userId},${input.now}
    FROM jurisdiction_directory
    WHERE census_id=${input.census} AND active=1 AND retired=0 AND NOT ${trackingFor("jurisdiction_id")}
      AND ${withinLimit(input)}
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
  // Both statements use the same pending rows inside one D1 batch. If the
  // request was withdrawn or already reviewed, neither statement touches it.
  const auditIds = Object.fromEntries(
    decision.ids.map((id) => [id, newTypeId("audit_event")]),
  );
  const pending = sql<boolean>`kind = 'place' AND target_id = ${targetId}
    AND status = 'pending' AND id IN (SELECT key FROM json_each(${JSON.stringify(auditIds)}))`;
  return [
    sql`INSERT INTO audit_event (id,actor_id,actor_role,action,target_id,proposal_id,note,at)
      SELECT json_extract(${JSON.stringify(auditIds)}, '$.' || id), ${decision.actor.id},
        ${decision.actor.role}, ${"tracking." + decision.status}, target_id,
        id, ${decision.note}, ${decision.now}
      FROM proposal WHERE ${pending}`.compile(db),
    db
      .updateTable("proposal")
      .set({
        status: decision.status,
        reviewed_by: decision.actor.id,
        reviewed_at: decision.now,
        review_note: decision.note,
      })
      .where(pending)
      .compile(),
  ];
}

type ReportAllowance = Pick<TrackingInput, "userId" | "now" | "dailyLimit">;

/**
 * Both kinds of reader submission spend the same allowance in the insert.
 * @param input Reader, current time and allowance.
 * @returns SQL condition for the rolling day.
 */
function withinLimit(input: ReportAllowance) {
  const since = new Date(Date.parse(input.now) - 86_400_000).toISOString();
  return sql<boolean>`(SELECT count(*) FROM proposal WHERE proposed_by=${input.userId} AND created_at>=${since}
    AND (kind='report' OR target_id GLOB 'census_*')) < ${input.dailyLimit}`;
}

/**
 * Save a problem report only if the reader has submissions left.
 * @param db Database.
 * @param input Report and allowance.
 * @param input.targetId A meeting or public body.
 * @param input.note The reader's explanation.
 * @returns Whether the report was saved.
 */
export async function submitReport(
  db: Db,
  input: ReportAllowance & { targetId: string; note: string },
): Promise<boolean> {
  const saved = await sql<{ id: string }>`
    INSERT INTO proposal (id,kind,target_id,reason,proposed_by,created_at)
    SELECT ${newTypeId("proposal")},'report',${input.targetId},${input.note},${input.userId},${input.now}
    WHERE ${withinLimit(input)} RETURNING id
  `.execute(db);
  return saved.rows.length > 0;
}
