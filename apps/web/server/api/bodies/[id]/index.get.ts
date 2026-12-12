import { getBody, getBodyLastVerifiedAt, type BodyRef } from "@pma/db";

/**
 * Adds the canonical page path to a body reference.
 * @param ref A body's ID and name.
 * @returns The reference with its `path`.
 */
function withPath(ref: BodyRef): BodyRef & { path: string } {
  return { ...ref, path: bodyPath(ref) };
}

/**
 * One body with its jurisdiction, related bodies, legal basis, and when an
 * import last confirmed its records.
 * @param event The current request; `id` is a body TypeID.
 * @returns The body, with canonical paths for every linked record.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const db = useDb(event);
  const body = await getBody(db, id);
  if (!body) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  return {
    ...body,
    lastVerifiedAt: await getBodyLastVerifiedAt(db, body.id),
    path: bodyPath(body),
    feeds: feedPaths(body.id),
    jurisdiction: {
      ...body.jurisdiction,
      path: jurisdictionPath(body.jurisdiction),
    },
    parent: body.parent ? withPath(body.parent) : null,
    subcommittees: body.subcommittees.map(withPath),
    relations: body.relations.map((r) =>
      Object.assign(r, { body: withPath(r.body) }),
    ),
    legalBasis: body.legalBasis.map((l) =>
      Object.assign(l, {
        actsThrough: l.actsThrough ? withPath(l.actsThrough) : null,
      }),
    ),
  };
});
