/**
 * Better Auth endpoints for accounts without a password (ADR 0026): signing
 * in and signing up with a recovery code, and what a person can change about
 * their own access. As a plugin, sessions, cookies and hooks work as usual.
 */
import {
  buildRemovePushDevices,
  confirmRecoveryCode,
  findRecoveryCodeOwner,
  recoveryCodeState,
  replaceRecoveryCode,
} from "@pma/db";
import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  formCsrfMiddleware,
} from "better-auth/api";
import { deleteSessionCookie, setSessionCookie } from "better-auth/cookies";
import { z } from "zod";

import { newPlaceholderEmail, randomAccountName } from "./account-names.ts";
import type { AuthConfig } from "./config.ts";
import { createAccount } from "./new-accounts.ts";
import { requireRecentSignIn } from "./recent-sign-in.ts";
import { newRecoveryCode, recoveryCodeHash } from "./recovery-code.ts";

const SIGN_IN_PATH = "/sign-in/recovery-code";

const codeBody = z.object({ code: z.string().max(200) });

/**
 * The same answer for a mistyped, replaced, suspended or unknown code.
 * @returns The error to throw.
 */
function wrongCode(): APIError {
  return new APIError("UNAUTHORIZED", {
    code: "WRONG_RECOVERY_CODE",
    message: "That code doesn't work",
  });
}

/**
 * Gives an account a new code, replacing any other.
 * @param config The database.
 * @param userId The account.
 * @returns The code, which is never readable again.
 */
async function giveCode(config: AuthConfig, userId: string): Promise<string> {
  const code = newRecoveryCode();
  const hash = await recoveryCodeHash(code);
  if (!hash) throw new Error("Made a malformed recovery code");
  await replaceRecoveryCode(config.db, userId, hash, new Date().toISOString());
  return code;
}

/**
 * Signs in with a code alone. Doing so shows the person has it saved.
 * @param config The database.
 * @returns The endpoint.
 */
const signInWithCode = (config: AuthConfig) =>
  createAuthEndpoint(
    SIGN_IN_PATH,
    { method: "POST", body: codeBody, use: [formCsrfMiddleware] },
    async (ctx) => {
      ctx.setHeader("cache-control", "no-store");
      const hash = await recoveryCodeHash(ctx.body.code);
      const userId = hash && (await findRecoveryCodeOwner(config.db, hash));
      if (!hash || !userId) throw wrongCode();
      const { internalAdapter } = ctx.context;
      const user = await internalAdapter.findUserById(userId);
      const session = user && (await internalAdapter.createSession(userId));
      if (!session) throw wrongCode();
      const now = new Date().toISOString();
      await confirmRecoveryCode(config.db, userId, hash, now);
      await setSessionCookie(ctx, { session, user });
      return ctx.json({ ok: true });
    },
  );

/**
 * Creates an account that has only a code. It doesn't sign in: the person
 * does that with the code, which shows they saved it.
 * @param config The database, and whether sign-ups are open.
 * @returns The endpoint.
 */
const signUpWithCode = (config: AuthConfig) =>
  createAuthEndpoint(
    "/sign-up/recovery-code",
    {
      method: "POST",
      body: z.object({ ticket: z.string().max(200) }),
      use: [formCsrfMiddleware],
    },
    async (ctx) => {
      ctx.setHeader("cache-control", "no-store");
      const userId = await createAccount(config, ctx, ctx.body.ticket);
      return ctx.json({ code: await giveCode(config, userId) });
    },
  );

/**
 * Replaces the signed-in person's code, ends their other sessions and turns
 * off notifications everywhere.
 * @param config The database.
 * @returns The endpoint.
 */
const makeCode = (config: AuthConfig) =>
  createAuthEndpoint(
    "/recovery-code/create",
    { method: "POST" },
    async (ctx) => {
      const { user, session } = await requireRecentSignIn(ctx);
      const code = await giveCode(config, user.id);
      await config.db
        .deleteFrom("auth_session")
        .where("user_id", "=", user.id)
        .where("token", "<>", session.token)
        .execute();
      await config.db.executeQuery(buildRemovePushDevices(config.db, user.id));
      return ctx.json({ code });
    },
  );

/**
 * Records that the signed-in person saved their new code.
 * @param config The database.
 * @returns The endpoint.
 */
const confirmCode = (config: AuthConfig) =>
  createAuthEndpoint(
    "/recovery-code/confirm",
    { method: "POST", body: codeBody },
    async (ctx) => {
      const { user } = await requireRecentSignIn(ctx);
      const hash = await recoveryCodeHash(ctx.body.code);
      const now = new Date().toISOString();
      if (!hash || !(await confirmRecoveryCode(config.db, user.id, hash, now)))
        throw new APIError("BAD_REQUEST", { code: "WRONG_RECOVERY_CODE" });
      return ctx.json({ ok: true });
    },
  );

/**
 * Ends every session the signed-in person has, this one included, and turns
 * off notifications everywhere.
 * @param config The database.
 * @returns The endpoint.
 */
const signOutEverywhere = (config: AuthConfig) =>
  createAuthEndpoint(
    "/account/sign-out-everywhere",
    { method: "POST" },
    async (ctx) => {
      const { user } = await requireRecentSignIn(ctx);
      await config.db
        .deleteFrom("auth_session")
        .where("user_id", "=", user.id)
        .execute();
      await config.db.executeQuery(buildRemovePushDevices(config.db, user.id));
      deleteSessionCookie(ctx);
      return ctx.json({ ok: true });
    },
  );

/**
 * Forgets the signed-in person's email address and the updates sent to it.
 * They need a saved code first, since a link could no longer reach them.
 * @param config The database, and whether sign-ups are open.
 * @returns The endpoint.
 */
const removeEmail = (config: AuthConfig) =>
  createAuthEndpoint(
    "/account/remove-email",
    { method: "POST" },
    async (ctx) => {
      const { user } = await requireRecentSignIn(ctx);
      if (!config.signUpsOpen) throw new APIError("NOT_FOUND");
      const code = await recoveryCodeState(config.db, user.id);
      if (!code?.confirmedAt) {
        throw new APIError("CONFLICT", { code: "RECOVERY_CODE_NEEDED" });
      }
      await config.db
        .deleteFrom("email_subscription")
        .where("email", "=", user.email.toLowerCase())
        .execute();
      await config.db
        .updateTable("auth_user")
        .set({
          email: newPlaceholderEmail(),
          email_verified: 0,
          name: randomAccountName(),
          updated_at: new Date().toISOString(),
        })
        .where("id", "=", user.id)
        .execute();
      return ctx.json({ ok: true });
    },
  );

/**
 * Accounts that sign in with a recovery code.
 * @param config The database, and whether sign-ups are open.
 * @returns The Better Auth plugin.
 */
export function recoveryCodes(config: AuthConfig) {
  return {
    id: "recovery-codes",
    endpoints: {
      signInWithRecoveryCode: signInWithCode(config),
      signUpWithRecoveryCode: signUpWithCode(config),
      createRecoveryCode: makeCode(config),
      confirmRecoveryCode: confirmCode(config),
      signOutEverywhere: signOutEverywhere(config),
      removeEmail: removeEmail(config),
    },
    // Tries per IP address, right or wrong.
    rateLimit: [
      {
        pathMatcher: (path) => path === SIGN_IN_PATH,
        window: 15 * 60,
        max: 10,
      },
    ],
  } satisfies BetterAuthPlugin;
}
