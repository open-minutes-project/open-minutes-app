import { listSearchBodies } from "@pma/db";

/**
 * Bodies and jurisdictions to filter search results by.
 * @param event The current request.
 * @returns Jurisdictions by name, each with its bodies by name.
 */
export default defineEventHandler(async (event) => {
  const groups = new Map<
    string,
    { id: string; name: string; bodies: { id: string; name: string }[] }
  >();
  for (const b of await listSearchBodies(useDb(event))) {
    let group = groups.get(b.jurisdictionId);
    if (!group) {
      group = { id: b.jurisdictionId, name: b.jurisdictionName, bodies: [] };
      groups.set(b.jurisdictionId, group);
    }
    group.bodies.push({ id: b.id, name: b.name });
  }
  return [...groups.values()];
});
