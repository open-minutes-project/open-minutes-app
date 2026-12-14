import type { Auth, SessionUser } from "@pma/auth";
import type { Db } from "@pma/db";

/** How the verification page names the worker CLI. */
export const TRANSCRIPTION_WORKER_CLIENT_NAME =
  "Open Minutes transcription worker";

const BLOCKED_DEVICE_PATHS = new Set([
  "/api/auth/device",
  "/api/auth/device/approve",
  "/api/auth/device/deny",
]);

/** A refusal the admin device endpoints can return with a readable reason. */
export class DeviceAuthorizationError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, message: string, code: string) {
    super(message);
    this.name = "DeviceAuthorizationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

/** One pending request shown on the admin verification page. */
export interface DeviceVerification {
  userCode: string;
  status: "pending";
  client: string;
}

/** What changing or reading a device request needs. */
export interface DeviceDecisionInput {
  auth: Auth;
  db: Db;
  admin: SessionUser;
  headers: Headers;
  userCode: unknown;
  now?: Date;
}

/**
 * Whether a path is Better Auth's own browser verification or decision
 * endpoint. The CLI's code and token endpoints stay available.
 * @param pathname The request's path.
 * @returns True when the app's admin wrappers must handle the operation.
 */
export function blocksDeviceAuthorizationEndpoint(pathname: string): boolean {
  const trimmed =
    pathname.length > 1 ? pathname.replaceAll(/\/+$/gu, "") : pathname;
  return BLOCKED_DEVICE_PATHS.has(trimmed);
}

/**
 * Normalizes a code the way Better Auth does for its default alphabet.
 * @param value What the admin typed.
 * @returns Uppercase letters and digits.
 */
export function normalizeUserCode(value: string): string {
  return value.replaceAll(/[^a-zA-Z0-9]/gu, "").toUpperCase();
}

/**
 * Validates the code an administrator supplied.
 * @param value The raw code.
 * @returns The trimmed code.
 */
export function readUserCode(value: unknown): string {
  if (typeof value !== "string" || normalizeUserCode(value) === "") {
    throw new DeviceAuthorizationError(
      400,
      "Enter the code shown by the setup command.",
      "invalid_code",
    );
  }
  if (value.length > 191) {
    throw new DeviceAuthorizationError(
      400,
      "That code is too long. Check the code shown by the setup command.",
      "invalid_code",
    );
  }
  return value.trim();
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
  const path =
    pathname.length > 1 ? pathname.replaceAll(/\/+$/gu, "") : pathname;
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

/** Details from a Better Auth error body. */
interface AuthFailureDetails {
  code: string;
  detail: string | undefined;
}

/**
 * Extracts the RFC 8628 code and description from a Better Auth error.
 * @param error The failure from `auth.api`.
 * @returns Its code and any detail text.
 */
function authFailureDetails(error: unknown): AuthFailureDetails {
  const body = (
    error as {
      body?: {
        error?: unknown;
        error_description?: unknown;
        message?: unknown;
      };
    }
  )?.body;
  const code = typeof body?.error === "string" ? body.error : "";
  const detail =
    typeof body?.error_description === "string"
      ? body.error_description
      : typeof body?.message === "string"
        ? body.message
        : undefined;
  return { code, detail };
}

const AUTH_FAILURES: Record<
  string,
  { statusCode: number; message: string; code: string }
> = {
  expired_token: {
    statusCode: 410,
    message: "This code has expired. Run setup again to get a new code.",
    code: "expired",
  },
  unauthorized: {
    statusCode: 401,
    message: "Sign in required",
    code: "unauthorized",
  },
  access_denied: {
    statusCode: 403,
    message: "You can't approve or deny this request.",
    code: "access_denied",
  },
  invalid_request: {
    statusCode: 409,
    message: "This code has already been processed or is no longer available.",
    code: "already_processed",
  },
  invalid_grant: {
    statusCode: 409,
    message: "This code has already been processed or is no longer available.",
    code: "already_processed",
  },
};

/**
 * Maps a Better Auth refusal to a clear admin-facing error.
 * @param error The failure from `auth.api`.
 * @param fallback What to say if it has no recognizable code.
 * @returns The mapped error.
 */
export function authFailure(
  error: unknown,
  fallback: string,
): DeviceAuthorizationError {
  if (error instanceof DeviceAuthorizationError) return error;
  const { code, detail } = authFailureDetails(error);
  const mapped = AUTH_FAILURES[code];
  if (!mapped) {
    return new DeviceAuthorizationError(
      500,
      fallback,
      "device_authorization_failed",
    );
  }
  return new DeviceAuthorizationError(
    mapped.statusCode,
    code === "access_denied" && detail ? detail : mapped.message,
    mapped.code,
  );
}
