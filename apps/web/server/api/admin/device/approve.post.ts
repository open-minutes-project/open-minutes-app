import { decideAdminDeviceRequest } from "../../../utils/device-authorization-http";

/**
 * Approves a pending transcription-worker enrollment code for an admin.
 * @param event The current request.
 * @returns Confirmation that the code was approved.
 */
export default defineEventHandler((event) =>
  decideAdminDeviceRequest(event, "approve"),
);
