/**
 * Removing agenda items a source no longer lists. Their documents are kept,
 * unlinked from the item, and press coverage linked to them moves to the
 * meeting.
 */
import { chunk, D1_MAX_PARAMETERS } from "@pma/db";
import { sql } from "kysely";

import type { PlanContext, Statements } from "./plan.ts";

/**
 * Plans removing items this source wrote that are no longer on the agenda.
 * Their documents are kept, unlinked from the item, and press coverage linked
 * to them moves to the meeting.
 * @param ctx The plan context.
 * @param removed The items to remove.
 * @param statements Where writes go.
 */
export function planRemovedItems(
  ctx: PlanContext,
  removed: readonly string[],
  statements: Statements,
): void {
  // A rewritten agenda can drop many items: D1 caps parameters per statement.
  // One parameter is left for the SET value.
  for (const ids of chunk(removed, D1_MAX_PARAMETERS - 1)) {
    statements.push(...removeItems(ctx, ids));
  }
}

/**
 * The statements that remove one statement-sized run of items.
 * @param ctx The plan context.
 * @param removed The items to remove, fewer than D1's parameter limit.
 * @returns The statements, in order.
 */
function removeItems(ctx: PlanContext, removed: readonly string[]): Statements {
  return [
    ctx.db
      .updateTable("artifact")
      .set({ agenda_item_id: null })
      .where("agenda_item_id", "in", removed)
      .compile(),
    sql`
      UPDATE OR IGNORE press_link
      SET meeting_id = (
        SELECT i.meeting_id FROM agenda_item AS i
        WHERE i.id = press_link.agenda_item_id
      ), agenda_item_id = NULL
      WHERE agenda_item_id IN (${sql.join(removed)})
    `.compile(ctx.db),
    // Left behind only when the meeting already had the same press item.
    ctx.db
      .deleteFrom("press_link")
      .where("agenda_item_id", "in", removed)
      .compile(),
    ctx.db
      .updateTable("agenda_item")
      .set({ parent_id: null })
      .where("parent_id", "in", removed)
      .compile(),
    ctx.db
      .deleteFrom("external_identifier")
      .where("record_id", "in", removed)
      .compile(),
    ctx.db.deleteFrom("agenda_item").where("id", "in", removed).compile(),
  ];
}
