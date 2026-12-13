import { listSearchBodies } from "@pma/db";

/**
 * The sidebar's tree: each jurisdiction with its bodies, by name.
 * @param event The current request.
 * @returns Jurisdictions with their paths, each with its bodies' paths.
 */
export default defineEventHandler(async (event) => {
  const groups = new Map<
    string,
    {
      id: string;
      name: string;
      path: string;
      bodies: { id: string; name: string; path: string }[];
    }
  >();
  for (const b of await listSearchBodies(useDb(event))) {
    let group = groups.get(b.jurisdictionId);
    if (!group) {
      const jurisdiction = { id: b.jurisdictionId, name: b.jurisdictionName };
      group = {
        ...jurisdiction,
        path: jurisdictionPath(jurisdiction),
        bodies: [],
      };
      groups.set(b.jurisdictionId, group);
    }
    group.bodies.push({ id: b.id, name: b.name, path: bodyPath(b) });
  }
  return [...groups.values()];
});
