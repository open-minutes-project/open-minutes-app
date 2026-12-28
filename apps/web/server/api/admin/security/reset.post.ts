import { buildSecurityReset } from "@pma/db";

/**
 * Signs this admin out everywhere, disconnects their apps and cancels the
 * changes those apps were waiting to make. Only takes access away, so it
 * doesn't ask for a new code.
 * @param event The current request.
 * @returns Confirmation. The session that asked has ended too.
 */
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const admin = await requireAdminInPerson(event);
  await runBatch(
    event,
    buildSecurityReset(useDb(event), actorOf(admin), new Date().toISOString()),
  );
  return { ok: true };
});
