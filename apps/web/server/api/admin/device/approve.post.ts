import { approveTranscriptionDeviceRequest } from "../../../utils/device-authorization";
import { DeviceAuthorizationError } from "../../../utils/device-authorization-errors";

/**
 * Approves a pending transcription-worker enrollment code for an admin.
 * @param event The current request.
 * @returns Confirmation that the code was approved.
 */
export default defineEventHandler(async (event) => {
  const admin = event.context.admin ?? (await requireAdmin(event));
  const body = (await readBody(event)) as { userCode?: unknown } | null;
  try {
    return await approveTranscriptionDeviceRequest({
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
