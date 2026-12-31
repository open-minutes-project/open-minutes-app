import type { Db } from "@pma/db";
import type { BetterAuthOptions } from "better-auth";

/** Where a passkey signs in. */
const PASSKEY_SIGN_IN = "/passkey/verify-authentication";

/** Ways in that must never open an admin's account (ADR 0026). */
const READERS_ONLY: ReadonlySet<string> = new Set([
  "/sign-in/recovery-code",
  "/passkey/verify-registration",
]);

/**
 * Decides whether a session may start, by any method. Suspended people get
 * none. Admins must use their own ways in, and only a passkey sign-in counts
 * as a second factor. Everyone else's sessions keep no address or browser.
 * @param db The database.
 * @returns Better Auth's `databaseHooks` option.
 */
export function sessionRules(db: Db): BetterAuthOptions["databaseHooks"] {
  return {
    session: {
      create: {
        before: async (session, ctx) => {
          const user = await db
            .selectFrom("auth_user")
            .select(["suspended_at", "role", "two_factor_enabled"])
            .where("id", "=", session.userId)
            .where("deleted_at", "is", null)
            .executeTakeFirst();
          if (!user || user.suspended_at) return false;
          if (user.role !== "admin") {
            return { data: { ...session, ipAddress: null, userAgent: null } };
          }
          if (READERS_ONLY.has(ctx?.path ?? "")) return false;
          if (ctx?.path !== PASSKEY_SIGN_IN) return true;
          if (!user.two_factor_enabled) return false;
          // The passkey plugin requires user verification before creating a session.
          return {
            data: { ...session, mfaVerifiedAt: new Date().toISOString() },
          };
        },
      },
    },
  };
}
