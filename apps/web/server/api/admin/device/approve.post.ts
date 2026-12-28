import { buildSecurityEvent } from "@pma/db";

import { decideAdminDeviceRequest } from "../../../utils/device-authorization-http";

/**
 * Approves a pending transcription-worker enrollment code for an admin.
 * @param event The current request.
 * @returns Confirmation that the code was approved.
 */
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const decided = await decideAdminDeviceRequest(event, "approve");
  const admin = event.context.admin ?? (await requireAdmin(event));
  await runBatch(event, [
    buildSecurityEvent(useDb(event), {
      actor: actorOf(admin),
      action: "device.approve",
      outcome: "succeeded",
      now: new Date().toISOString(),
    }),
  ]);
  return decided;
});
