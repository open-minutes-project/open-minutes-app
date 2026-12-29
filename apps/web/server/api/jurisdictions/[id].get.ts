import { getJurisdiction, meetingsIn } from "@pma/db";

/** Most meetings listed on each side of now. */
const limit = 5;

/**
 * One jurisdiction with its bodies, and their next and latest meetings.
 * @param event The current request; `id` is a jurisdiction TypeID.
 * @returns The jurisdiction, with canonical paths for it, its bodies
 *   and the meetings. Cancelled meetings are left out.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const db = useDb(event);
  const jurisdiction = await getJurisdiction(db, id);
  if (!jurisdiction) {
    throw createError({
      statusCode: 404,
      statusMessage: "No such jurisdiction",
    });
  }
  const now = new Date().toISOString();
  const [upcoming, recent] = await Promise.all([
    meetingsIn(db, [id], { upcoming: true, limit }, now),
    meetingsIn(db, [id], { upcoming: false, limit }, now),
  ]);
  const names = new Map(jurisdiction.bodies.map((b) => [b.id, b.name]));
  return {
    ...jurisdiction,
    path: jurisdictionPath(jurisdiction),
    upcoming: upcoming.map((m) => Object.assign(m, { path: meetingPath(m) })),
    recent: recent.map((m) => Object.assign(m, { path: meetingPath(m) })),
    bodies: jurisdiction.bodies.map((b) =>
      Object.assign(b, {
        path: bodyPath(b),
        parentName: b.parentId ? (names.get(b.parentId) ?? null) : null,
      }),
    ),
  };
});
