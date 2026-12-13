import { listAccounts } from "@pma/db";

/**
 * Everyone who has signed in, requests to contribute first.
 * @param event The current request.
 * @returns The accounts.
 */
export default defineEventHandler(async (event) => {
  if (!event.context.admin) await requireAdmin(event);
  return listAccounts(useDb(event));
});
