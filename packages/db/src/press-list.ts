/**
 * Reading press coverage (issue #33): every item with its links for the
 * admin pages, and the coverage shown on meeting, body and person pages.
 */
import type { Db } from "./index.ts";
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
  const rows = await db
    .selectFrom("press_link as l")
    .leftJoin("auth_user as u", "u.id", "l.added_by")
    .select([
      "l.id",
      "l.press_item_id as itemId",
      "l.meeting_id",
      "l.agenda_item_id",
      "l.body_id",
      "l.person_id",
      "u.email as addedBy",
      "l.added_at as addedAt",
    ])
    .where("l.press_item_id", "in", itemIds)
    .orderBy("l.added_at")
    .orderBy("l.id")
    .execute();
  return rows.map((r) => ({
    id: r.id,
    itemId: r.itemId,
    targetId: (r.meeting_id ?? r.agenda_item_id ?? r.body_id ?? r.person_id)!,
    addedBy: r.addedBy,
    addedAt: r.addedAt,
  }));
}

/**
 * Press items with their links (meetings, agenda items, bodies, then people),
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
      "u.email as addedBy",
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
  return items.map((item) =>
    Object.assign(item, {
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
 * The press coverage to show on a meeting, body or person page, newest first.
 * A meeting's includes articles linked to any of its agenda items.
 * @param db The database.
 * @param id A meeting, body or person TypeID.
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
    .select([
      "p.id",
      "p.url",
      "p.headline",
      "p.outlet",
      "p.author",
      "p.published_on as publishedOn",
      "p.archive_url as archiveUrl",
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
  const items = new Map<string, PressCoverageItem>();
  for (const { itemId, itemNumber, itemTitle, ...press } of rows) {
    let item = items.get(press.id);
    if (!item) {
      item = { ...press, agendaItems: [] };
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
 * Every press item's URL, for link-health checks (#31) to queue alongside
 * artifacts' URLs.
 * @param db The database.
 * @returns The URLs.
 */
export async function listPressUrls(db: Db): Promise<string[]> {
  const rows = await db.selectFrom("press_item").select("url").execute();
  return rows.map((r) => r.url);
}
