/**
 * Reading press coverage: every item with its links for the
 * admin pages, and the coverage shown on meeting and body pages.
 */
import { emailOrName } from "./account-email.ts";
import type { Db } from "./index.ts";
import { selectInChunks } from "./limits.ts";
import {
  describePressTargets,
  pressTargetColumn,
  pressTargetKind,
  pressTargetKinds,
  type PressCoverageItem,
  type PressItemDetail,
} from "./press.ts";

/**
 * Loads the links of some press items, oldest first.
 * @param db The database.
 * @param itemIds Press item TypeIDs.
 * @returns One row per link, with its target's ID and who added it.
 */
export async function listPressLinks(db: Db, itemIds: readonly string[]) {
  if (itemIds.length === 0) return [];
  // Each item's links come from one run, so they stay oldest first.
  const rows = await selectInChunks(
    itemIds,
    async (ids) =>
      await db
        .selectFrom("press_link as l")
        .leftJoin("auth_user as u", "u.id", "l.added_by")
        .select([
          "l.id",
          "l.press_item_id as itemId",
          "l.meeting_id",
          "l.agenda_item_id",
          "l.body_id",
          "u.email as adderEmail",
          "u.name as adderName",
          "l.added_at as addedAt",
        ])
        .where("l.press_item_id", "in", ids)
        .orderBy("l.added_at")
        .orderBy("l.id")
        .execute(),
  );
  return rows.map((r) => ({
    id: r.id,
    itemId: r.itemId,
    targetId: (r.meeting_id ?? r.agenda_item_id ?? r.body_id)!,
    addedBy: emailOrName(r.adderEmail, r.adderName),
    addedAt: r.addedAt,
  }));
}

/**
 * Press items with their links (meetings, agenda items, then bodies),
 * for the admin pages; newest article first.
 * @param db The database.
 * @param id One press item to load; omit for all of them.
 * @returns The items.
 */
export async function listPressItems(
  db: Db,
  id?: string,
): Promise<PressItemDetail[]> {
  let query = db
    .selectFrom("press_item as p")
    .leftJoin("auth_user as u", "u.id", "p.added_by")
    .select([
      "p.id",
      "p.url",
      "p.headline",
      "p.outlet",
      "p.author",
      "p.published_on as publishedOn",
      "p.archive_url as archiveUrl",
      "u.email as adderEmail",
      "u.name as adderName",
      "p.created_at as createdAt",
    ])
    .orderBy("p.published_on", "desc")
    .orderBy("p.created_at", "desc");
  if (id !== undefined) query = query.where("p.id", "=", id);
  const items = await query.execute();
  const links = await listPressLinks(
    db,
    items.map((i) => i.id),
  );
  const targets = await describePressTargets(db, [
    ...new Set(links.map((l) => l.targetId)),
  ]);
  const byItem = Map.groupBy(links, (l) => l.itemId);
  return items.map(({ adderEmail, adderName, ...item }) =>
    Object.assign(item, {
      addedBy: emailOrName(adderEmail, adderName),
      links: (byItem.get(item.id) ?? [])
        .flatMap((l) => {
          const target = targets.get(l.targetId);
          return target
            ? [{ ...target, addedBy: l.addedBy, addedAt: l.addedAt }]
            : [];
        })
        .toSorted(
          (a, b) =>
            pressTargetKinds.indexOf(a.kind) - pressTargetKinds.indexOf(b.kind),
        ),
    }),
  );
}

/**
 * Folds coverage rows, one per link, into one entry per press item.
 * @param rows The rows, in display order.
 * @returns The items, each with the agenda items it's linked to.
 */
function groupCoverage(
  rows: readonly (Omit<PressCoverageItem, "broken" | "agendaItems"> & {
    broken: unknown;
    itemId: string | null;
    itemNumber: string | null;
    itemTitle: string | null;
  })[],
): PressCoverageItem[] {
  const items = new Map<string, PressCoverageItem>();
  for (const { itemId, itemNumber, itemTitle, broken, ...press } of rows) {
    let item = items.get(press.id);
    if (!item) {
      item = { ...press, broken: Boolean(broken), agendaItems: [] };
      items.set(press.id, item);
    }
    if (itemId && itemTitle) {
      item.agendaItems.push({
        id: itemId,
        number: itemNumber,
        title: itemTitle,
      });
    }
  }
  return [...items.values()];
}

/**
 * The press coverage to show on a meeting or body page, newest first.
 * A meeting's includes articles linked to any of its agenda items.
 * @param db The database.
 * @param id A meeting or body TypeID.
 * @returns The items, or an empty list for any other ID.
 */
export async function listPressCoverage(
  db: Db,
  id: string,
): Promise<PressCoverageItem[]> {
  const kind = pressTargetKind(id);
  if (kind === undefined || kind === "agenda_item") return [];
  const rows = await db
    .selectFrom("press_link as l")
    .innerJoin("press_item as p", "p.id", "l.press_item_id")
    .leftJoin("agenda_item as i", "i.id", "l.agenda_item_id")
    .leftJoin("link_check as c", "c.url", "p.url")
    .select([
      "p.id",
      "p.url",
      "p.headline",
      "p.outlet",
      "p.author",
      "p.published_on as publishedOn",
      // The admin's archived copy, else a snapshot the link check found.
      (eb) => eb.fn.coalesce("p.archive_url", "c.archive_url").as("archiveUrl"),
      (eb) => eb("c.status", "=", "broken").as("broken"),
      "i.id as itemId",
      "i.number as itemNumber",
      "i.title as itemTitle",
    ])
    .where((eb) =>
      kind === "meeting"
        ? eb.or([eb("l.meeting_id", "=", id), eb("i.meeting_id", "=", id)])
        : eb(`l.${pressTargetColumn[kind]}`, "=", id),
    )
    .orderBy("p.published_on", "desc")
    .orderBy("p.created_at", "desc")
    .orderBy("i.position")
    .execute();
  return groupCoverage(rows);
}
