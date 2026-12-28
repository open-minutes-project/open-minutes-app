/** HTTP entry points for admin-controlled device authorization. */
import type { H3Event } from "h3";

import { requireAdmin, requireFreshAdmin, useAuth } from "./auth.ts";
import { useDb } from "./db.ts";
import {
  DeviceAuthorizationError,
  type DeviceDecisionInput,
  type DeviceVerification,
} from "./device-authorization-errors.ts";
import {
  approveTranscriptionDeviceRequest,
  denyTranscriptionDeviceRequest,
  verifyTranscriptionDeviceRequest,
} from "./device-authorization.ts";

const BLOCKED_DEVICE_PATHS = new Set([
  "/api/auth/device",
  "/api/auth/device/approve",
  "/api/auth/device/deny",
]);

/**
 * Whether a path is Better Auth's own browser verification or decision
 * endpoint. The CLI's code and token endpoints stay available.
 * @param pathname The request's path.
 * @returns True when the app's admin wrappers must handle the operation.
 */
export function blocksDeviceAuthorizationEndpoint(pathname: string): boolean {
  const trimmed = pathname.replace(/\/+$/u, "");
  return BLOCKED_DEVICE_PATHS.has(trimmed);
}

/**
 * Better Auth 1.7's device-token endpoint only accepts JSON, while RFC 8628
 * clients send form encoding. Converts that one request shape before Better
 * Auth handles it; every other request passes through untouched.
 * @param request The incoming web request.
 * @param pathname Its path.
 * @returns A JSON token request, or the original request.
 */
export async function normalizeDeviceTokenRequest(
  request: Request,
  pathname: string,
): Promise<Request> {
  const path = pathname.replace(/\/+$/u, "");
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (
    path !== "/api/auth/device/token" ||
    request.method !== "POST" ||
    !contentType.includes("application/x-www-form-urlencoded")
  ) {
    return request;
  }
  const form = new URLSearchParams(await request.text());
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  return new Request(request.url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      grant_type: form.get("grant_type"),
      device_code: form.get("device_code"),
      client_id: form.get("client_id"),
    }),
    redirect: request.redirect,
    signal: request.signal,
  });
}

/**
 * Turns an expected device-flow refusal into an H3 error and rethrows anything
 * else unchanged.
 * @param error The caught failure.
 * @returns Never; always throws.
 */
function throwDeviceAuthorizationError(error: unknown): never {
  if (!(error instanceof DeviceAuthorizationError)) throw error;
  throw createError({
    statusCode: error.statusCode,
    statusMessage: error.message,
    data: {
      error: error.code,
      ...(error.deviceStatus ? { status: error.deviceStatus } : {}),
    },
  });
}

/**
 * Builds the domain input shared by the admin device endpoints.
 * @param event The current request.
 * @param userCode The submitted code, if any.
 * @returns The verified admin, auth instance, database, headers and code.
 */
async function adminDecisionInput(
  event: H3Event,
  userCode: unknown,
): Promise<DeviceDecisionInput> {
  const admin = event.context.admin ?? (await requireAdmin(event));
  return {
    auth: useAuth(event),
    db: useDb(event),
    admin,
    headers: event.headers,
    userCode,
  };
}

/**
 * Verifies and claims a pending worker code for the signed-in admin.
 * @param event The current request.
 * @returns The pending code and client name.
 */
export async function verifyAdminDeviceRequest(
  event: H3Event,
): Promise<DeviceVerification> {
  try {
    return await verifyTranscriptionDeviceRequest(
      await adminDecisionInput(event, getQuery(event).user_code),
    );
  } catch (error) {
    throwDeviceAuthorizationError(error);
  }
}

/**
 * Approves or denies a pending worker code for the signed-in admin.
 * @param event The current request.
 * @param decision Whether to approve or deny the request.
 * @returns Confirmation that the request was decided.
 */
export async function decideAdminDeviceRequest(
  event: H3Event,
  decision: "approve" | "deny",
): Promise<{ ok: true }> {
  const body = (await readBody(event)) as { userCode?: unknown } | null;
  // A worker keeps its access after this session ends (ADR 0024).
  if (decision === "approve") await requireFreshAdmin(event);
  try {
    const input = await adminDecisionInput(event, body?.userCode);
    return decision === "approve"
      ? await approveTranscriptionDeviceRequest(input)
      : await denyTranscriptionDeviceRequest(input);
  } catch (error) {
    throwDeviceAuthorizationError(error);
  }
}
