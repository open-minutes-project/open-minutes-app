/**
 * What happens around Better Auth's second-factor endpoints (ADR 0024): the
 * session is marked once a code is accepted, factor changes need a recent
 * code, guesses are limited, and each change is recorded.
 */
import {
  buildSecurityEvent,
  takeRateLimit,
  type Db,
  type SecurityAction,
} from "@pma/db";
import type { BetterAuthOptions } from "better-auth";
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api";

import { isFresh, type AssuredUser, type SessionProof } from "./assurance.ts";
import type { AuthConfig } from "./config.ts";
import { guardPasskeys, relabelPasskeyOptions } from "./passkeys.ts";
import { roleOf } from "./roles.ts";

/** Endpoints that check a code. */
const VERIFY_PATHS: ReadonlySet<string> = new Set([
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
]);

/** Endpoints that change an existing second factor. */
const CHANGE_PATHS: ReadonlyMap<string, SecurityAction> = new Map([
  ["/passkey/verify-registration", "security.passkey_add"],
  ["/passkey/delete-passkey", "security.passkey_remove"],
  ["/two-factor/disable", "security.disable"],
  ["/two-factor/generate-backup-codes", "security.backup_codes"],
]);

/** Codes a signed-in session may try. Better Auth limits sign-in itself. */
const TRIES = { windowMs: 15 * 60 * 1000, max: 10 };

/**
 * Better Auth endpoints that stay closed. Passwords and addresses are set
 * with `pnpm admin:create`, never through the API, and showing the
 * authenticator secret again would let a password stand in for the code.
 */
export const CLOSED_AUTH_PATHS = [
  "/passkey/update-passkey",
  "/change-email",
  "/change-password",
  "/delete-user",
  "/request-password-reset",
  "/reset-password",
  "/two-factor/get-totp-uri",
  "/update-session",
  "/update-user",
];

type Context = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/** Who was acting before the endpoint ran, since it may replace the session. */
interface Acting {
  user: AssuredUser & { id: string };
  /** Setting up a second factor, rather than using one. */
  enrolling: boolean;
}

const acting = new WeakMap<object, Acting>();

/**
 * Who a code is for: the signed-in person, or whoever just gave the right
 * password and is halfway through signing in.
 * @param ctx The request.
 * @param db The database.
 * @returns The person and their session, if any.
 */
async function whoIsActing(ctx: Context, db: Db) {
  const current = await getSessionFromCtx(ctx);
  if (current) {
    return {
      user: current.user as Acting["user"],
      session: current.session as SessionProof,
    };
  }
  const cookie = ctx.context.createAuthCookie("two_factor");
  const challenge = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
  if (!challenge) return;
  const pending =
    await ctx.context.internalAdapter.findVerificationValue(challenge);
  if (!pending) return;
  const row = await db
    .selectFrom("auth_user")
    .select(["id", "role", "suspended_at", "two_factor_enabled"])
    .where("id", "=", pending.value)
    .executeTakeFirst();
  return (
    row && {
      user: {
        id: row.id,
        role: row.role,
        suspendedAt: row.suspended_at,
        twoFactorEnabled: Boolean(row.two_factor_enabled),
      },
      session: undefined,
    }
  );
}

/**
 * Refuses a factor change without a recent code, and too many guesses.
 * @param ctx The request.
 * @param config The database, and whether sign-ups are open.
 * @returns Nothing; throws to refuse.
 */
async function before(ctx: Context, config: AuthConfig): Promise<void> {
  const { db } = config;
  const aboutPasskeys = ctx.path.startsWith("/passkey/");
  if (aboutPasskeys) await guardPasskeys(ctx, config);
  const verifying = VERIFY_PATHS.has(ctx.path);
  if (!verifying && !CHANGE_PATHS.has(ctx.path)) return;
  if ((ctx.body as { trustDevice?: boolean } | undefined)?.trustDevice) {
    throw new APIError("BAD_REQUEST", {
      message: "Trusted devices aren't used here",
    });
  }
  const who = await whoIsActing(ctx, db);
  if (!who) return;
  // The rest is for admins; a reader's own passkeys aren't an audited change.
  if (aboutPasskeys && roleOf(who.user) !== "admin") return;
  const now = new Date();
  acting.set(ctx.context, {
    user: who.user,
    enrolling: !who.user.twoFactorEnabled,
  });
  if (!verifying) {
    if (who.session && isFresh(who.user, who.session, "required", now)) return;
    throw new APIError("FORBIDDEN", {
      message: "Enter a code from your authenticator app first",
      code: "FRESH_CODE_NEEDED",
    });
  }
  if (!who.session) return;
  const limit = { ...TRIES, now };
  if (await takeRateLimit(db, `second-factor:${who.user.id}`, limit)) return;
  throw new APIError("TOO_MANY_REQUESTS", { message: "Too many codes tried" });
}

/**
 * Which event an endpoint's result is, if it's one to keep.
 * @param path The endpoint.
 * @param enrolling Whether the person was setting up a second factor.
 * @returns The audit action; undefined for an ordinary code.
 */
function eventFor(
  path: string,
  enrolling: boolean,
): SecurityAction | undefined {
  const change = CHANGE_PATHS.get(path);
  if (change) return change;
  if (enrolling) return "security.enroll";
  return path === "/two-factor/verify-backup-code"
    ? "security.recover"
    : undefined;
}

/**
 * Marks the session that passed, and ends the person's other sessions when
 * their second factor was turned on or off: those were trusted under the old
 * arrangement.
 * @param ctx The request, after its endpoint succeeded.
 * @param db The database.
 * @param who Who was acting.
 * @param now The time, ISO 8601.
 * @returns Nothing.
 */
async function updateSessions(
  ctx: Context,
  db: Db,
  who: Acting,
  now: string,
): Promise<void> {
  const returned = ctx.context.returned as { token?: string } | undefined;
  // Turning a factor on or off replaces the session; the new one counts.
  const token = ctx.context.newSession?.session.token ?? returned?.token;
  if (!token) return;
  const verified = VERIFY_PATHS.has(ctx.path);
  if (verified || ctx.path === "/two-factor/disable") {
    await db
      .updateTable("auth_session")
      .set({ mfa_verified_at: verified ? now : null })
      .where("token", "=", token)
      .where("user_id", "=", who.user.id)
      .execute();
  }
  if (ctx.path === "/two-factor/disable") {
    await db
      .deleteFrom("auth_passkey")
      .where("user_id", "=", who.user.id)
      .execute();
  }
  if (who.enrolling || ctx.path === "/two-factor/disable") {
    await db
      .deleteFrom("auth_session")
      .where("user_id", "=", who.user.id)
      .where("token", "<>", token)
      .execute();
  }
}

/**
 * Updates sessions and records what happened.
 * @param ctx The request, after its endpoint ran.
 * @param db The database.
 * @returns Nothing.
 */
async function after(ctx: Context, db: Db): Promise<void> {
  await relabelPasskeyOptions(ctx);
  const who = acting.get(ctx.context);
  if (!who) return;
  const now = new Date().toISOString();
  const failed = ctx.context.returned instanceof Error;
  if (!failed) await updateSessions(ctx, db, who, now);
  const action = eventFor(ctx.path, who.enrolling);
  if (!action) return;
  await db.executeQuery(
    buildSecurityEvent(db, {
      actor: { id: who.user.id, role: roleOf(who.user) },
      action,
      outcome: failed ? "failed" : "succeeded",
      now,
    }),
  );
}

/**
 * Better Auth's request hooks for passkeys and the second factor.
 * @param config The database, and whether sign-ups are open.
 * @returns The `hooks` option.
 */
export function secondFactorHooks(
  config: AuthConfig,
): BetterAuthOptions["hooks"] {
  return {
    before: createAuthMiddleware((ctx) => before(ctx, config)),
    after: createAuthMiddleware((ctx) => after(ctx, config.db)),
  };
}
