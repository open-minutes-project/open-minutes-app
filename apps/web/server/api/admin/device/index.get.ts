import { verifyAdminDeviceRequest } from "../../../utils/device-authorization-http";

/**
 * Checks a transcription-worker enrollment code for the signed-in admin and
 * claims it for their session.
 * @param event The current request.
 * @returns The pending code and client name.
 */
export default defineEventHandler((event) => verifyAdminDeviceRequest(event));
