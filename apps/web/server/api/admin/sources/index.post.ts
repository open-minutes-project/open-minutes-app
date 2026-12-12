/**
 * Adds a source. Its settings must pass the plugin's `configSchema`.
 * @param event The current request; the body is the source form.
 * @returns The new source's ID.
 */
export default defineEventHandler(async (event): Promise<{ id: string }> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const input = await readSourceInput(event);
  const id = await saveSource(event, input);
  setResponseStatus(event, 201);
  return { id };
});
