import type { Db } from "@pma/db";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { bearer, magicLink, twoFactor } from "better-auth/plugins";

import { transcriptionWorkerDeviceAuthorization } from "./device-authorization.ts";
import { adminPasskeys } from "./passkeys.ts";
import { can } from "./roles.ts";
import { CLOSED_AUTH_PATHS, secondFactorHooks } from "./second-factor.ts";

export { TRANSCRIPTION_WORKER_CLIENT_ID } from "./device-authorization.ts";

export * from "./assurance.ts";
export * from "./roles.ts";
export { APIError } from "better-auth/api";

/** The role that may use admin pages and admin APIs. */
export const ADMIN_ROLE = "admin";

/** How long an emailed sign-in link works, in seconds. */
export const SIGN_IN_LINK_SECONDS = 15 * 60;

/** Sends one sign-in link. Throw an `APIError` to refuse, such as when rate limited. */
export type SendSignInLink = (link: {
  email: string;
  token: string;
  /** The `callbackURL` that was asked for: where to go after signing in. */
  next: string | null;
  request: Request | undefined;
}) => Promise<void>;

/** Settings that differ between local, test, and production. */
export interface AuthConfig {
  /** The app's database. Better Auth's tables live beside the app's own. */
  db: Db;
  /** Signs session cookies. At least 32 characters; a Worker secret in prod. */
  secret: string;
  /** The site's origin, such as `https://example.org`. */
  baseURL: string;
  /**
   * Emails a reader their sign-in link (ADR 0012). Without it, sign-in links
   * are refused.
   */
  sendSignInLink?: SendSignInLink;
  /** Validate table mappings in development only. Tests check migrations separately. */
  validateSchema?: boolean;
}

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
        // New accounts, from an emailed sign-in link, are readers.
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
 * Whether an address belongs to an admin.
 * @param db The database.
 * @param email The address, as typed.
 * @returns `true` for an admin's address.
 */
async function isAdminEmail(db: Db, email: string): Promise<boolean> {
  const user = await db
    .selectFrom("auth_user")
    .select("role")
    .where("email", "=", email.trim().toLowerCase())
    .executeTakeFirst();
  return user?.role === ADMIN_ROLE;
}

/**
 * Email-link sign-in for readers (ADR 0012). The first sign-in with an
 * address creates a reader.
 * @param config Where to send links.
 * @returns The Better Auth plugin.
 */
function signInLinks(config: AuthConfig) {
  return magicLink({
    expiresIn: SIGN_IN_LINK_SECONDS,
    storeToken: "hashed",
    // Per IP; per-address limits are up to `sendSignInLink`.
    rateLimit: { window: 60 * 60, max: 10 },
    sendMagicLink: async ({ email, token, url }, ctx) => {
      if (!config.sendSignInLink) {
        throw new Error("Sign-in links aren't configured");
      }
      // Admins sign in with a password and second factor; an emailed link
      // would skip both. Answer as if sent, so the form reveals nothing.
      if (await isAdminEmail(config.db, email)) return;
      const next = new URL(url).searchParams.get("callbackURL");
      await config.sendSignInLink({
        email,
        token,
        next,
        request: ctx?.request,
      });
    },
  });
}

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
 * Hooks that stop a suspended person from starting a session, by any method.
 * @param db The database.
 * @returns Better Auth's `databaseHooks` option.
 */
function refuseSuspended(db: Db): BetterAuthOptions["databaseHooks"] {
  return {
    session: {
      create: {
        before: async (session, ctx) => {
          const user = await db
            .selectFrom("auth_user")
            .select(["suspended_at", "role", "two_factor_enabled"])
            .where("id", "=", session.userId)
            .executeTakeFirst();
          if (!user || user.suspended_at) return false;
          if (ctx?.path !== "/passkey/verify-authentication") return true;
          if (user.role !== ADMIN_ROLE || !user.two_factor_enabled)
            return false;
          // The passkey plugin requires user verification before creating a session.
          return {
            data: { ...session, mfaVerifiedAt: new Date().toISOString() },
          };
        },
      },
    },
  };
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
      // API. Everyone else signs in with an emailed link.
      disableSignUp: true,
    },
    plugins: [
      adminPasskeys(new URL(config.baseURL)),
      signInLinks(config),
      adminSecondFactor(),
      transcriptionWorkerDeviceAuthorization(),
      bearer(),
    ],
    disabledPaths: CLOSED_AUTH_PATHS,
    hooks: secondFactorHooks(config.db),
    databaseHooks: refuseSuspended(config.db),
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
