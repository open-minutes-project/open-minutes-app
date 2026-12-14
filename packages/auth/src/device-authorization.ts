import { deviceAuthorization } from "better-auth/plugins";

/** The only client Better Auth's device flow authorizes. */
export const TRANSCRIPTION_WORKER_CLIENT_ID =
  "open-minutes-transcription-worker";

/**
 * Device authorization for enrolling a transcription worker. Its table and
 * columns follow our naming (ADR 0007), and only the worker CLI may use it.
 * @returns The Better Auth plugin.
 */
export function transcriptionWorkerDeviceAuthorization() {
  return deviceAuthorization({
    expiresIn: "10m",
    interval: "5s",
    verificationUri: "/admin/device",
    validateClient: (clientId) => clientId === TRANSCRIPTION_WORKER_CLIENT_ID,
    schema: {
      deviceCode: {
        modelName: "auth_device_code",
        fields: {
          deviceCode: "device_code",
          userCode: "user_code",
          userId: "user_id",
          expiresAt: "expires_at",
          status: "status",
          lastPolledAt: "last_polled_at",
          pollingInterval: "polling_interval",
          clientId: "client_id",
          scope: "scope",
        },
      },
    },
  });
}
