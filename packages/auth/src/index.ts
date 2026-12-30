import { betterAuth, type BetterAuthOptions } from "better-auth";
import { bearer, twoFactor } from "better-auth/plugins";

import type { AuthConfig } from "./config.ts";
import { transcriptionWorkerDeviceAuthorization } from "./device-authorization.ts";
import { passkeys } from "./passkeys.ts";
import { recoveryCodes } from "./recovery-plugin.ts";
import { can } from "./roles.ts";
import { CLOSED_AUTH_PATHS, secondFactorHooks } from "./second-factor.ts";
import { sessionRules } from "./session-rules.ts";
import { signInLinks } from "./sign-in-links.ts";

export { TRANSCRIPTION_WORKER_CLIENT_ID } from "./device-authorization.ts";

export * from "./assurance.ts";
export type * from "./config.ts";
export * from "./roles.ts";
export { hashSecret } from "./recovery-code.ts";
export { SIGN_IN_LINK_SECONDS } from "./sign-in-links.ts";
export { issueSignUpTicket } from "./sign-up-tickets.ts";
export { APIError } from "better-auth/api";

/** The role that may use admin pages and admin APIs. */
export const ADMIN_ROLE = "admin";

/**
 * Maps camelCase field names to snake_case columns, so Better Auth's tables
 * follow the same naming as the rest of the schema.
 * @param names Better Auth's field names for one model.
 * @returns A `fields` option for that model.
 */
function snakeCase<const T extends string>(names: T[]): Record<T, string> {
  return Object.fromEntries(
    names.map((name) => [
      name,
      name.replaceAll(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`),
    ]),
  ) as Record<T, string>;
}

/**
 * Table and column names, and extra fields: everything that shapes the
 * database schema. Must match `packages/db/migrations`; a unit test checks.
 */
const schemaOptions = {
  user: {
    modelName: "auth_user",
    fields: snakeCase(["emailVerified", "createdAt", "updatedAt"]),
    additionalFields: {
      role: {
        type: "string",
        required: true,
        // Every new account is a reader; admins are made by script.
        defaultValue: "reader",
        // Never settable through Better Auth's API.
        input: false,
      },
      suspendedAt: {
        type: "string",
        required: false,
        fieldName: "suspended_at",
        input: false,
      },
    },
  },
  session: {
    modelName: "auth_session",
    fields: snakeCase([
      "expiresAt",
      "createdAt",
      "updatedAt",
      "ipAddress",
      "userAgent",
      "userId",
    ]),
    additionalFields: {
      // When this session last passed a second factor (ADR 0024).
      mfaVerifiedAt: {
        type: "string",
        required: false,
        fieldName: "mfa_verified_at",
        input: false,
      },
    },
  },
  account: {
    modelName: "auth_account",
    fields: snakeCase([
      "accountId",
      "providerId",
      "userId",
      "accessToken",
      "refreshToken",
      "idToken",
      "accessTokenExpiresAt",
      "refreshTokenExpiresAt",
      "createdAt",
      "updatedAt",
    ]),
  },
  verification: {
    modelName: "auth_verification",
    fields: snakeCase(["expiresAt", "createdAt", "updatedAt"]),
  },
  rateLimit: {
    // Workers don't share memory between requests, so counts live in D1.
    enabled: true,
    storage: "database",
    modelName: "auth_rate_limit",
    fields: snakeCase(["lastRequest"]),
  },
} satisfies BetterAuthOptions;

/**
 * A second factor (TOTP, with backup codes) for password sign-in, which only
 * admins use (ADR 0012). Its table and column follow our naming (ADR 0007).
 * @returns The Better Auth plugin.
 */
function adminSecondFactor() {
  return twoFactor({
    issuer: "Open Minutes Project",
    schema: {
      user: { fields: { twoFactorEnabled: "two_factor_enabled" } },
      twoFactor: {
        modelName: "auth_two_factor",
        fields: {
          backupCodes: "backup_codes",
          userId: "user_id",
          failedVerificationCount: "failed_verification_count",
          lockedUntil: "locked_until",
        },
      },
    },
  });
}

/**
 * Better Auth options for this app.
 * @param config Database, secret, and origin.
 * @returns Options for `betterAuth()`.
 */
export function authOptions(config: AuthConfig) {
  return {
    ...schemaOptions,
    appName: "Open Minutes Project",
    baseURL: config.baseURL,
    basePath: "/api/auth",
    secret: config.secret,
    // The app's own Kysely instance (`createDb` in @pma/db). D1 has no
    // interactive transactions, so Better Auth runs steps one at a time.
    database: { db: config.db, type: "sqlite", transaction: false },
    emailAndPassword: {
      enabled: true,
      // Admin passwords are set with `pnpm admin:create`, never through the
      // API. Everyone else uses a passkey, a code or an emailed link.
      disableSignUp: true,
    },
    plugins: [
      passkeys(config),
      recoveryCodes(config),
      signInLinks(config),
      adminSecondFactor(),
      transcriptionWorkerDeviceAuthorization(),
      bearer(),
    ],
    disabledPaths: CLOSED_AUTH_PATHS,
    hooks: secondFactorHooks(config),
    databaseHooks: sessionRules(config.db),
    advanced: {
      // Cloudflare sets this to the visitor's IP; used for rate limiting.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      database: { validateSchema: config.validateSchema ?? false },
    },
    telemetry: { enabled: false },
  } satisfies BetterAuthOptions;
}

/**
 * Creates the Better Auth instance. Cheap enough to call once per request,
 * which is how Workers hand out bindings and secrets.
 * @param config Database, secret, and origin.
 * @returns The auth instance: `handler` for `/api/auth/*`, `api` for server
 *   calls such as `getSession`.
 */
export function createAuth(config: AuthConfig) {
  return betterAuth(authOptions(config));
}

export type Auth = ReturnType<typeof createAuth>;

/** The signed-in user, as returned by `auth.api.getSession`. */
export type SessionUser = NonNullable<
  Awaited<ReturnType<Auth["api"]["getSession"]>>
>["user"];

/**
 * Whether a session's user may use admin pages and APIs.
 * @param user The signed-in user, if any.
 * @returns `true` only for a user with the admin role.
 */
export function isAdmin(user: SessionUser | null | undefined): boolean {
  return can(user, "admin:tools");
}
