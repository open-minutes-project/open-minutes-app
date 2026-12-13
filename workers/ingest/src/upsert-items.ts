/**
 * Plans a meeting's agenda items and the matters they link to (ADR 0005).
 * Items are matched to the ones already stored by identifier, then by number
 * and title, so a revised agenda updates items instead of replacing them.
 */
import { newTypeId } from "@pma/db";
import type { AgendaItem, Meeting } from "@pma/source-sdk";
import { sql } from "kysely";

import {
  addIdentifiers,
  changedFields,
  findByIdentifiers,
  idKey,
  loadLocks,
  mapBody,
  mergeExtras,
  type PlanContext,
  type Statements,
} from "./plan.ts";

interface StoredItem {
  id: string;
  number: string | null;
  title: string;
  description: string | null;
  body_id: string | null;
  matter_id: string | null;
  position: number;
  extras: string;
  source_id: string | null;
}

/**
 * Normalizes a title for matching: case, spacing and punctuation ignored.
 * @param title An agenda item title.
 * @returns The comparable form.
 */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Finds or plans the matter an item belongs to.
 * @param plan The shared planning state; `matters` holds ones already resolved.
 * @param item The plugin's item.
 * @returns The matter's ID, or null when the item has none.
 */
async function resolveMatter(
  plan: ItemPlan,
  item: AgendaItem,
): Promise<string | null> {
  const { ctx, statements, matters: seen } = plan;
  const matter = item.matter;
  if (!matter) return null;
  for (const id of matter.identifiers) {
    const known = seen.get(idKey(id));
    if (known) return known;
  }
  const [found] = await findByIdentifiers(
    ctx.db,
    matter.identifiers,
    "matter_",
  );
  const matterId = found ?? newTypeId("matter");
  if (!found) {
    statements.push(
      ctx.db
        .insertInto("matter")
        .values({
          id: matterId,
          title: matter.title ?? item.title,
          source_id: ctx.source.id,
        })
        .compile(),
    );
  }
  addIdentifiers(ctx, matterId, matter.identifiers, statements);
  for (const id of matter.identifiers) seen.set(idKey(id), matterId);
  return matterId;
}

/**
 * Matches the plugin's items to stored ones.
 * @param ctx The plan context.
 * @param items The plugin's items.
 * @param stored Items already stored for the meeting.
 * @returns For each plugin item, the stored item it updates, if any.
 */
async function matchItems(
  ctx: PlanContext,
  items: readonly AgendaItem[],
  stored: readonly StoredItem[],
): Promise<(StoredItem | undefined)[]> {
  const byId = new Map(stored.map((s) => [s.id, s]));
  const used = new Set<string>();
  const take = (s: StoredItem | undefined) => {
    if (!s || used.has(s.id)) return;
    used.add(s.id);
    return s;
  };
  const byIdentifier = await Promise.all(
    items.map(async (item) => {
      const [found] = await findByIdentifiers(
        ctx.db,
        item.identifiers ?? [],
        "agenda_item_",
      );
      return found === undefined ? undefined : byId.get(found);
    }),
  );
  const first = byIdentifier.map((s) => take(s));
  return items.map((item, i) => {
    if (first[i]) return first[i];
    const title = normalizeTitle(item.title);
    const sameTitle = stored.filter(
      (s) => !used.has(s.id) && normalizeTitle(s.title) === title,
    );
    const sameNumber = sameTitle.find((s) => s.number === (item.order ?? null));
    return take(
      sameNumber ?? (sameTitle.length === 1 ? sameTitle[0] : undefined),
    );
  });
}

/** What planning one agenda item needs besides the item. */
interface ItemPlan {
  ctx: PlanContext;
  meetingId: string;
  locks: Awaited<ReturnType<typeof loadLocks>>;
  matters: Map<string, string>;
  statements: Statements;
}

/**
 * Plans the insert or update of one agenda item.
 * @param plan The shared planning state.
 * @param item The plugin's item.
 * @param index Its position on the agenda, from 0.
 * @param current The stored item it matched, if any.
 * @returns The item's ID.
 */
async function planItem(
  plan: ItemPlan,
  item: AgendaItem,
  index: number,
  current: StoredItem | undefined,
): Promise<string> {
  const { ctx, statements } = plan;
  const id = current?.id ?? newTypeId("agenda_item");
  const fields = {
    number: item.order ?? null,
    title: item.title,
    description: item.description ?? null,
    body_id: item.body ? mapBody(ctx, item.body) : null,
    matter_id: await resolveMatter(plan, item),
    position: index + 1,
    extras: mergeExtras(current?.extras, ctx.source.pluginId, item.extras),
  };
  if (current) {
    const set = changedFields(
      ctx,
      { id, current, ownerId: current.source_id, locked: plan.locks.get(id) },
      fields,
      statements,
    );
    Object.assign(set, {
      source_id: current.source_id ?? ctx.source.id,
      last_import_run_id: ctx.runId,
      updated_at: ctx.now,
    });
    statements.push(
      ctx.db.updateTable("agenda_item").set(set).where("id", "=", id).compile(),
    );
  } else {
    const row = Object.assign(fields, {
      id,
      meeting_id: plan.meetingId,
      source_id: ctx.source.id,
      last_import_run_id: ctx.runId,
    });
    statements.push(ctx.db.insertInto("agenda_item").values(row).compile());
  }
  addIdentifiers(ctx, id, item.identifiers ?? [], statements);
  return id;
}

/**
 * Plans removing items this source wrote that are no longer on the agenda.
 * Their documents are kept, unlinked from the item, and press coverage linked
 * to them moves to the meeting.
 * @param ctx The plan context.
 * @param removed The items to remove.
 * @param statements Where writes go.
 */
function planRemovedItems(
  ctx: PlanContext,
  removed: readonly string[],
  statements: Statements,
): void {
  if (removed.length === 0) return;
  statements.push(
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
  );
}

/**
 * Plans a meeting's agenda: updates matched items, adds new ones, and removes
 * ones this source wrote that are no longer on the agenda.
 * @param ctx The plan context.
 * @param meetingId The meeting.
 * @param meeting The plugin's meeting.
 * @param statements Where writes go.
 * @returns Item key → agenda item ID, for linking artifacts.
 */
export async function planAgendaItems(
  ctx: PlanContext,
  meetingId: string,
  meeting: Meeting,
  statements: Statements,
): Promise<Map<string, string>> {
  const stored = await ctx.db
    .selectFrom("agenda_item")
    .select([
      "id",
      "number",
      "title",
      "description",
      "body_id",
      "matter_id",
      "position",
      "extras",
      "source_id",
    ])
    .where("meeting_id", "=", meetingId)
    .execute();
  const matched = await matchItems(ctx, meeting.agendaItems, stored);
  const plan: ItemPlan = {
    ctx,
    meetingId,
    locks: await loadLocks(
      ctx.db,
      stored.map((s) => s.id),
    ),
    matters: new Map(),
    statements,
  };
  const keys = new Map<string, string>();
  for (const [index, item] of meeting.agendaItems.entries()) {
    // oxlint-disable-next-line no-await-in-loop -- items share the matter cache, so they plan in order
    keys.set(item.key, await planItem(plan, item, index, matched[index]));
  }
  const kept = new Set(keys.values());
  const removed = stored
    .filter((s) => !kept.has(s.id) && s.source_id === ctx.source.id)
    .map((s) => s.id);
  planRemovedItems(ctx, removed, statements);
  return keys;
}
