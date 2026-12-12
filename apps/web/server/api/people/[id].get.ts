import { getPerson } from "@pma/db";

/**
 * One person with their memberships.
 * @param event The current request; `id` is a person TypeID.
 * @returns The person, with canonical paths for them and each body.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const person = await getPerson(useDb(event), id);
  if (!person) {
    throw createError({ statusCode: 404, statusMessage: "No such person" });
  }
  return Object.assign(person, {
    path: personPath(person),
    memberships: person.memberships.map((m) =>
      Object.assign(m, {
        body: Object.assign(m.body, { path: bodyPath(m.body) }),
        jurisdiction: Object.assign(m.jurisdiction, {
          path: jurisdictionPath(m.jurisdiction),
        }),
      }),
    ),
  });
});
