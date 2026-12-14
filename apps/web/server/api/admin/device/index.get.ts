import { verifyTranscriptionDeviceRequest } from "../../../utils/device-authorization";
import { DeviceAuthorizationError } from "../../../utils/device-authorization-errors";

/**
 * Checks a transcription-worker enrollment code for the signed-in admin and
 * claims it for their session.
 * @param event The current request.
 * @returns The pending code and client name.
 */
export default defineEventHandler(async (event) => {
  const admin = event.context.admin ?? (await requireAdmin(event));
  try {
    return await verifyTranscriptionDeviceRequest({
      auth: useAuth(event),
      db: useDb(event),
      admin,
      headers: event.headers,
      userCode: getQuery(event).user_code,
    });
  } catch (error) {
    if (error instanceof DeviceAuthorizationError) {
      throw createError({
        statusCode: error.statusCode,
        statusMessage: error.message,
        data: { error: error.code },
      });
    }
    throw error;
  }
});
