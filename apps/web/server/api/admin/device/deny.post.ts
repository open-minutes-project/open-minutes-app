import { decideAdminDeviceRequest } from "../../../utils/device-authorization-http";

/**
 * Denies a pending transcription-worker enrollment code for an admin.
 * @param event The current request.
 * @returns Confirmation that the code was denied.
 */
export default defineEventHandler((event) =>
  decideAdminDeviceRequest(event, "deny"),
);
