import { denyTranscriptionDeviceRequest } from "../../../utils/device-authorization";
import { DeviceAuthorizationError } from "../../../utils/device-authorization-errors";

/**
 * Denies a pending transcription-worker enrollment code for an admin.
 * @param event The current request.
 * @returns Confirmation that the code was denied.
 */
export default defineEventHandler(async (event) => {
  const admin = event.context.admin ?? (await requireAdmin(event));
  const body = (await readBody(event)) as { userCode?: unknown } | null;
  try {
    return await denyTranscriptionDeviceRequest({
      auth: useAuth(event),
      db: useDb(event),
      admin,
      headers: event.headers,
      userCode: body?.userCode,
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
