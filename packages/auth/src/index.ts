import type { Db } from "@pma/db";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { magicLink } from "better-auth/plugins";

import { can } from "./roles.ts";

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
    sendMagicLink: async ({ email, token }, ctx) => {
      if (!config.sendSignInLink) {
        throw new Error("Sign-in links aren't configured");
      }
      await config.sendSignInLink({ email, token, request: ctx?.request });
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
        before: async (session) => {
          const user = await db
            .selectFrom("auth_user")
            .select("suspended_at")
            .where("id", "=", session.userId)
            .executeTakeFirst();
          return Boolean(user && !user.suspended_at);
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
    // The app's own Kysely instance (kysely-d1 dialect). D1 has no
    // interactive transactions, so Better Auth runs steps one at a time.
    database: { db: config.db, type: "sqlite", transaction: false },
    emailAndPassword: {
      enabled: true,
      // Admin passwords are set with `pnpm admin:create`, never through the
      // API. Everyone else signs in with an emailed link.
      disableSignUp: true,
    },
    plugins: [signInLinks(config)],
    databaseHooks: refuseSuspended(config.db),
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
  return can(user, "admin:tools");
}
