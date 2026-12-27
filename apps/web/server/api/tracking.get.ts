import { directoryEntry, pendingTracking } from "@pma/db";

/**
 * Private request form data, including only this person's pending status.
 * @param event A signed-in visitor and the selected Census listing.
 * @returns The listing and request status.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "tracking:request");
  setResponseHeader(event, "cache-control", "private, no-store");
  const census = String(getQuery(event).census ?? "");
  const db = useDb(event);
  const [entry, pending] = await Promise.all([
    directoryEntry(db, census),
    pendingTracking(db, user.id, census),
  ]);
  if (!entry)
    throw createError({ statusCode: 404, statusMessage: "Listing not found" });
  return { ...entry, pending: Boolean(pending) };
});
