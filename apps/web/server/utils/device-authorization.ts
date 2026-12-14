import {
  isAdmin,
  TRANSCRIPTION_WORKER_CLIENT_ID,
  type SessionUser,
} from "@pma/auth";
import type { Db } from "@pma/db";

import {
  authFailure,
  DeviceAuthorizationError,
  normalizeUserCode,
  readUserCode,
  TRANSCRIPTION_WORKER_CLIENT_NAME,
  type DeviceDecisionInput,
  type DeviceVerification,
} from "./device-authorization-errors.ts";

/**
 * Reads a message for a code that is no longer pending.
 * @param status Its stored status.
 * @returns A readable refusal.
 */
function processedMessage(status: string): string {
  if (status === "approved") return "This code has already been approved.";
  if (status === "denied") return "This code has already been denied.";
  return "This code has already been processed.";
}

/**
 * Loads one device request by either its exact or normalized user code.
 * @param db The database.
 * @param userCode The code an admin typed.
 * @returns The stored row, if any.
 */
async function findDeviceCode(db: Db, userCode: string) {
  const normalized = normalizeUserCode(userCode);
  return await db
    .selectFrom("auth_device_code")
    .select(["user_code", "user_id", "expires_at", "status", "client_id"])
    .where((eb) =>
      eb.or([eb("user_code", "=", userCode), eb("user_code", "=", normalized)]),
    )
    .executeTakeFirst();
}

/** A device-code row returned by {@link findDeviceCode}. */
type DeviceCodeRow = NonNullable<Awaited<ReturnType<typeof findDeviceCode>>>;

/**
 * Refuses a device request unless it is pending for this worker and admin.
 * @param row The stored request.
 * @param admin The signed-in administrator.
 * @param now The current time.
 * @returns Nothing.
 */
function assertPendingRequest(
  row: DeviceCodeRow,
  admin: SessionUser,
  now: Date,
): void {
  if (row.client_id !== TRANSCRIPTION_WORKER_CLIENT_ID) {
    throw new DeviceAuthorizationError(
      400,
      "This code isn't from the Open Minutes transcription worker.",
      "unknown_client",
    );
  }
  if (new Date(row.expires_at).getTime() <= now.getTime()) {
    throw new DeviceAuthorizationError(
      410,
      "This code has expired. Run setup again to get a new code.",
      "expired",
    );
  }
  if (row.status !== "pending") {
    throw new DeviceAuthorizationError(
      409,
      processedMessage(row.status),
      "already_processed",
      row.status,
    );
  }
  if (row.user_id && row.user_id !== admin.id) {
    throw new DeviceAuthorizationError(
      403,
      "This code is already being handled by another administrator.",
      "claimed",
    );
  }
}

/**
 * Loads a device request and validates that this admin may still decide it.
 * @param db The database.
 * @param admin The signed-in administrator.
 * @param userCode What the administrator typed.
 * @param now The current time.
 * @returns The pending row.
 */
async function pendingRequest(
  db: Db,
  admin: SessionUser,
  userCode: unknown,
  now: Date,
) {
  if (!isAdmin(admin)) {
    throw new DeviceAuthorizationError(403, "Admins only", "forbidden");
  }
  const value = readUserCode(userCode);
  const row = await findDeviceCode(db, value);
  if (!row) {
    throw new DeviceAuthorizationError(
      404,
      "This code isn't valid. Check the code shown by the setup command.",
      "unknown_code",
    );
  }
  assertPendingRequest(row, admin, now);
  return row;
}

/**
 * Verifies a worker enrollment code for an admin and claims it for their
 * session, so a different admin cannot decide it.
 * @param input The current auth instance, admin, headers and code.
 * @returns The pending request details for the verification page.
 */
export async function verifyTranscriptionDeviceRequest(
  input: DeviceDecisionInput,
): Promise<DeviceVerification> {
  const now = input.now ?? new Date();
  const row = await pendingRequest(input.db, input.admin, input.userCode, now);
  let verified: { status: string; client_id?: string | null };
  try {
    verified = await input.auth.api.deviceVerify({
      query: { user_code: row.user_code },
      headers: input.headers,
    });
  } catch (error) {
    throw authFailure(
      error,
      "The code couldn't be verified. Run setup again and try the new code.",
    );
  }
  if (verified.status !== "pending") {
    throw new DeviceAuthorizationError(
      409,
      "This code has already been processed.",
      "already_processed",
      verified.status,
    );
  }
  if (verified.client_id !== TRANSCRIPTION_WORKER_CLIENT_ID) {
    throw new DeviceAuthorizationError(
      403,
      "This code is already being handled by another administrator.",
      "claimed",
    );
  }
  return {
    userCode: row.user_code,
    status: "pending",
    client: TRANSCRIPTION_WORKER_CLIENT_NAME,
  };
}

/**
 * Approves or denies a pending worker enrollment after verifying it belongs to
 * this administrator and worker client.
 * @param input The current auth instance, admin, headers and code.
 * @param decision Whether to approve or deny the request.
 * @returns Confirmation that the request was decided.
 */
async function decideTranscriptionDeviceRequest(
  input: DeviceDecisionInput,
  decision: "approve" | "deny",
): Promise<{ ok: true }> {
  const verified = await verifyTranscriptionDeviceRequest(input);
  try {
    if (decision === "approve") {
      await input.auth.api.deviceApprove({
        body: { userCode: verified.userCode },
        headers: input.headers,
      });
    } else {
      await input.auth.api.deviceDeny({
        body: { userCode: verified.userCode },
        headers: input.headers,
      });
    }
  } catch (error) {
    throw authFailure(
      error,
      decision === "approve"
        ? "The code couldn't be approved. Try setup again."
        : "The code couldn't be denied. Try setup again.",
    );
  }
  return { ok: true };
}

/**
 * Approves a pending worker enrollment after verifying it belongs to this
 * administrator and worker client.
 * @param input The current auth instance, admin, headers and code.
 * @returns Confirmation that the request was approved.
 */
export function approveTranscriptionDeviceRequest(
  input: DeviceDecisionInput,
): Promise<{ ok: true }> {
  return decideTranscriptionDeviceRequest(input, "approve");
}

/**
 * Denies a pending worker enrollment after verifying it belongs to this
 * administrator and worker client.
 * @param input The current auth instance, admin, headers and code.
 * @returns Confirmation that the request was denied.
 */
export function denyTranscriptionDeviceRequest(
  input: DeviceDecisionInput,
): Promise<{ ok: true }> {
  return decideTranscriptionDeviceRequest(input, "deny");
}
