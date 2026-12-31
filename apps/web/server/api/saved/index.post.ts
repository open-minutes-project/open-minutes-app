/**
 * Saves or removes a meeting or a moment, for a page that stays open. The
 * form without JavaScript is `/saved/change`.
 * @param event The current request; see `readSavedChange`.
 * @returns What became of it.
 */
export default defineEventHandler(async (event) => {
  const user = await savedOwner(event);
  const change = await readSavedChange(event);
  return { outcome: await changeSaved(event, user.id, change) };
});
