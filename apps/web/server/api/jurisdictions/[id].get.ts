import { getJurisdiction } from "@pma/db";

/**
 * One jurisdiction with its bodies.
 * @param event The current request; `id` is a jurisdiction TypeID.
 * @returns The jurisdiction, with canonical paths for it and its bodies.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const jurisdiction = await getJurisdiction(useDb(event), id);
  if (!jurisdiction) {
    throw createError({
      statusCode: 404,
      statusMessage: "No such jurisdiction",
    });
  }
  const names = new Map(jurisdiction.bodies.map((b) => [b.id, b.name]));
  return {
    ...jurisdiction,
    path: jurisdictionPath(jurisdiction),
    bodies: jurisdiction.bodies.map((b) =>
      Object.assign(b, {
        path: bodyPath(b),
        parentName: b.parentId ? (names.get(b.parentId) ?? null) : null,
      }),
    ),
  };
});
