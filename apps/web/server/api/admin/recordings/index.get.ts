import { listRecordingChannelRows, type RecordingChannelRow } from "@pma/db";

/**
 * Every body's recording channels, with each one's last check.
 * @param event The current request.
 * @returns The channels.
 */
export default defineEventHandler(
  async (event): Promise<RecordingChannelRow[]> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    return await listRecordingChannelRows(useDb(event));
  },
);
