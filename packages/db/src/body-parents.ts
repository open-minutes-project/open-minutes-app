/** Parent-body choices and cycle prevention for admin body edits. */
import type { Db } from "./index.ts";
import { parseTypeId } from "./typeid.ts";

/**
 * Lists bodies that can be chosen as a parent without creating a cycle.
 * @param db The database.
 * @param bodyId The body being edited.
 * @returns Other bodies, by name, excluding itself and its descendants.
 */
export async function listBodyParentOptions(
  db: Db,
  bodyId: string,
): Promise<{ id: string; name: string }[]> {
  const rows = await db
    .selectFrom("body")
    .select(["id", "name", "parent_id"])
    .orderBy("name")
    .execute();
  const children = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.parent_id) continue;
    const siblings = children.get(row.parent_id) ?? [];
    siblings.push(row.id);
    children.set(row.parent_id, siblings);
  }
  const excluded = new Set([bodyId]);
  const queue = [bodyId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const child of children.get(current) ?? []) {
      if (excluded.has(child)) continue;
      excluded.add(child);
      queue.push(child);
    }
  }
  return rows
    .filter((row) => !excluded.has(row.id))
    .map(({ id, name }) => ({ id, name }));
}

/**
 * Checks that a chosen parent exists and would not make a cycle.
 * @param db The database.
 * @param bodyId The body being edited.
 * @param parentId The chosen parent, or null for none.
 * @returns A readable problem, or undefined when the parent is allowed.
 */
export async function bodyParentError(
  db: Db,
  bodyId: string,
  parentId: string | null,
): Promise<string | undefined> {
  if (!parentId) return undefined;
  if (parentId === bodyId) return "A body can't be its own parent";
  if (!parseTypeId(parentId, "body")) return "Choose a valid parent body";
  const rows = await db
    .selectFrom("body")
    .select(["id", "parent_id"])
    .execute();
  const parents = new Map(rows.map((row) => [row.id, row.parent_id]));
  if (!parents.has(parentId)) return "Choose an existing body";
  const seen = new Set<string>();
  let current: string | null | undefined = parentId;
  while (current) {
    if (current === bodyId) {
      return "A body can't choose one of its descendants as its parent";
    }
    if (seen.has(current)) break;
    seen.add(current);
    current = parents.get(current);
  }
  return undefined;
}
