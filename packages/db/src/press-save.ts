/**
 * Writes for adding, editing and deleting press items from the admin pages
 * (issue #33). Links are checked to exist by the caller; this module only
 * builds the statements.
 */
import type { CompiledQuery } from "kysely";

import type { Db } from "./index.ts";
import { listPressLinks } from "./press-list.ts";
import {
  pressTargetColumn,
  pressTargetKind,
  type PressInput,
} from "./press.ts";
import { newTypeId } from "./typeid.ts";

/**
 * Builds the statements that change an item's links to match the targets:
 * links that stay are left alone, keeping who added them and when.
 * @param db The database.
 * @param id The press item.
 * @param targets The records it should link to.
 * @param options Whether the item is new, who, and when.
 * @param options.isNew Whether the item is new, with no links yet.
 * @param options.userId The admin saving it.
 * @param options.now The current time, as ISO 8601.
 * @returns The statements.
 */
async function buildSaveLinks(
  db: Db,
  id: string,
  targets: readonly string[],
  options: { isNew: boolean; userId: string; now: string },
): Promise<CompiledQuery[]> {
  const existing = options.isNew ? [] : await listPressLinks(db, [id]);
  const wanted = new Set(targets);
  const kept = new Set(
    existing.filter((l) => wanted.has(l.targetId)).map((l) => l.targetId),
  );
  const removed = existing.filter((l) => !wanted.has(l.targetId));
  const added = [...wanted].filter((t) => !kept.has(t));
  const statements: CompiledQuery[] = [];
  if (removed.length > 0) {
    statements.push(
      db
        .deleteFrom("press_link")
        .where(
          "id",
          "in",
          removed.map((l) => l.id),
        )
        .compile(),
    );
  }
  if (added.length > 0) {
    statements.push(
      db
        .insertInto("press_link")
        .values(
          added.map((target) => {
            const kind = pressTargetKind(target);
            if (!kind) throw new Error(`Not a press target: ${target}`);
            return {
              id: newTypeId("press_link"),
              press_item_id: id,
              [pressTargetColumn[kind]]: target,
              added_by: options.userId,
              added_at: options.now,
            };
          }),
        )
        .compile(),
    );
  }
  return statements;
}

/**
 * Builds the statements that add a press item, or replace an existing one's
 * fields and links. Links that stay keep who added them and when. Run them in
 * one D1 batch so an item is never left half-saved.
 * @param db The database.
 * @param input The item's fields; targets already checked to exist.
 * @param options Which item to edit (omit to add one), who, and when.
 * @param options.id The item to edit.
 * @param options.userId The admin saving it.
 * @param options.now The current time, as ISO 8601.
 * @returns The item's ID and the statements to run.
 */
export async function buildSavePressItem(
  db: Db,
  input: PressInput,
  options: { id?: string | undefined; userId: string; now: string },
): Promise<{ id: string; statements: CompiledQuery[] }> {
  const id = options.id ?? newTypeId("press_item");
  const fields = {
    url: input.url,
    headline: input.headline,
    outlet: input.outlet,
    author: input.author,
    published_on: input.publishedOn,
    archive_url: input.archiveUrl,
    updated_at: options.now,
  };
  const save = options.id
    ? db.updateTable("press_item").set(fields).where("id", "=", id).compile()
    : db
        .insertInto("press_item")
        .values({
          id,
          ...fields,
          added_by: options.userId,
          created_at: options.now,
        })
        .compile();
  const links = await buildSaveLinks(db, id, input.targets, {
    isNew: options.id === undefined,
    userId: options.userId,
    now: options.now,
  });
  return { id, statements: [save, ...links] };
}

/**
 * Builds the statements that delete a press item and its links.
 * @param db The database.
 * @param id A press item TypeID.
 * @returns The statements to run in one batch.
 */
export function buildDeletePressItem(db: Db, id: string): CompiledQuery[] {
  return [
    db.deleteFrom("press_link").where("press_item_id", "=", id).compile(),
    db.deleteFrom("press_item").where("id", "=", id).compile(),
  ];
}
