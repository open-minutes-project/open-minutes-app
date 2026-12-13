/**
 * Adds a press item and its links.
 * @param event The current request; the body is the press form.
 * @returns The new item's ID.
 */
export default defineEventHandler(async (event): Promise<{ id: string }> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) event.context.admin = await requireAdmin(event);
  const input = await readPressInput(event);
  const id = await savePressItem(event, input);
  setResponseStatus(event, 201);
  return { id };
});
