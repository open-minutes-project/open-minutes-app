import type { Db } from "@pma/db";
import { betterAuth, type BetterAuthOptions } from "better-auth";

/** The role that may use admin pages and admin APIs. */
export const ADMIN_ROLE = "admin";

/** Settings that differ between local, test, and production. */
export interface AuthConfig {
  /** The app's database. Better Auth's tables live beside the app's own. */
  db: Db;
  /** Signs session cookies. At least 32 characters; a Worker secret in prod. */
  secret: string;
  /** The site's origin, such as `https://example.org`. */
  baseURL: string;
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
        defaultValue: "user",
        // Never settable through Better Auth's API.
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
    // The app's own Kysely instance (kysely-d1 dialect). D1 has no
    // interactive transactions, so Better Auth runs steps one at a time.
    database: { db: config.db, type: "sqlite", transaction: false },
    emailAndPassword: {
      enabled: true,
      // Accounts are created with `pnpm admin:create`, never through the API.
      disableSignUp: true,
    },
    advanced: {
      // Cloudflare sets this to the visitor's IP; used for rate limiting.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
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
  return user?.role === ADMIN_ROLE;
}
