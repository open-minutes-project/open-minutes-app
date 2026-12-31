import { getAuthenticatorName, passkey } from "@better-auth/passkey";
import { recoveryCodeState, type Db } from "@pma/db";
import {
  APIError,
  getSessionFromCtx,
  type createAuthMiddleware,
} from "better-auth/api";

import { passkeyLabel } from "./account-names.ts";
import {
  assuranceNeed,
  isFresh,
  type AssuredUser,
  type SessionProof,
} from "./assurance.ts";
import type { AuthConfig } from "./config.ts";
import { createAccount, nameNewAccount } from "./new-accounts.ts";
import { can, roleOf } from "./roles.ts";

type Context = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/** Signing in with a passkey, which anyone may try. */
const SIGN_IN_PATHS: ReadonlySet<string> = new Set([
  "/passkey/generate-authenticate-options",
  "/passkey/verify-authentication",
]);

const OPTIONS_PATH = "/passkey/generate-register-options";
const REGISTER_PATH = "/passkey/verify-registration";

/**
 * Lets someone signed out register a passkey only to create an account.
 * `resolveUser` checks their ticket.
 * @param ctx The Better Auth request.
 * @param signUpsOpen Whether anyone may create an account.
 * @returns Nothing; throws if access is refused.
 */
function guardSignUp(ctx: Context, signUpsOpen: boolean): void {
  const registering = ctx.path === OPTIONS_PATH || ctx.path === REGISTER_PATH;
  if (!signUpsOpen || !registering) throw new APIError("UNAUTHORIZED");
  const body = ctx.body as { createSession?: boolean } | undefined;
  if (ctx.path === REGISTER_PATH && body?.createSession !== true) {
    throw new APIError("BAD_REQUEST");
  }
}

/**
 * Keeps someone from removing their only way back in.
 * @param db The database.
 * @param userId The account.
 * @returns Nothing; throws if it's their last passkey and they have no code.
 */
async function guardLastPasskey(db: Db, userId: string): Promise<void> {
  const keys = await db
    .selectFrom("auth_passkey")
    .select("id")
    .where("user_id", "=", userId)
    .limit(2)
    .execute();
  if (keys.length > 1) return;
  if ((await recoveryCodeState(db, userId))?.confirmedAt) return;
  throw new APIError("CONFLICT", {
    code: "RECOVERY_CODE_NEEDED",
    message: "Save a recovery code before removing your last passkey",
  });
}

/**
 * Only signing in, and creating an account with a ticket, are public.
 * Managing passkeys takes a session, and changing them a recent sign-in: for
 * an enrolled admin, a recent second factor (ADR 0024, ADR 0026). The plugin
 * doesn't check this itself, since sign-up has no session.
 * @param ctx The Better Auth request.
 * @param config The database, and whether sign-ups are open.
 * @returns Nothing; throws if access is refused.
 */
export async function guardPasskeys(
  ctx: Context,
  config: Pick<AuthConfig, "db" | "signUpsOpen">,
): Promise<void> {
  if (SIGN_IN_PATHS.has(ctx.path)) return;
  const current = await getSessionFromCtx<AssuredUser, SessionProof>(ctx);
  if (!current) {
    guardSignUp(ctx, config.signUpsOpen === true);
    return;
  }
  const { user, session } = current;
  const now = new Date();
  if (
    roleOf(user) === "public" ||
    assuranceNeed(user, session, "required", now)
  ) {
    throw new APIError("FORBIDDEN");
  }
  if (ctx.path === "/passkey/list-user-passkeys") return;
  if (!isFresh(user, session, "required", now)) {
    throw new APIError("FORBIDDEN", {
      code: "FRESH_CODE_NEEDED",
      message: "Verify again to manage passkeys",
    });
  }
  // A new session would restart the clock on what counts as recent.
  if ((ctx.body as { createSession?: boolean } | undefined)?.createSession) {
    throw new APIError("BAD_REQUEST");
  }
  if (ctx.path === "/passkey/delete-passkey" && !can(user, "admin:tools")) {
    await guardLastPasskey(config.db, user.id);
  }
}

/**
 * Names a signed-in reader's account in the passkey prompt. The plugin would
 * show the stored email address, which may be a placeholder.
 * @param ctx The request, after its endpoint succeeded.
 * @returns Nothing.
 */
export async function relabelPasskeyOptions(ctx: Context): Promise<void> {
  if (ctx.path !== OPTIONS_PATH) return;
  const options = ctx.context.returned as
    | { user?: { name: string; displayName: string } }
    | undefined;
  const current = await getSessionFromCtx<AssuredUser>(ctx);
  if (!options?.user || !current || can(current.user, "admin:tools")) return;
  const label = passkeyLabel(current.user);
  options.user.name = label;
  options.user.displayName = label;
}

/**
 * Passkeys for everyone, with device verification for both registering and
 * signing in. Registering without a session creates an account.
 * @param config The site's origin, database, and whether sign-ups are open.
 * @returns The Better Auth passkey plugin.
 */
export function passkeys(config: AuthConfig) {
  const site = new URL(config.baseURL);
  return passkey({
    rpID: site.hostname,
    origin: site.origin,
    rpName: "Open Minutes Project",
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
    registration: {
      requireSession: false,
      resolveUser: async ({ context }) => {
        const name = await nameNewAccount(config, context);
        // Not an account's ID: there is none until the passkey is verified.
        return { id: `new:${crypto.randomUUID()}`, name, displayName: name };
      },
      afterVerification: async ({ ctx, context, verification }) => {
        const name =
          getAuthenticatorName(verification.registrationInfo?.aaguid) ??
          "Passkey";
        if (await getSessionFromCtx(ctx)) return { name };
        return { userId: await createAccount(config, ctx, context), name };
      },
    },
    schema: {
      passkey: {
        modelName: "auth_passkey",
        fields: {
          publicKey: "public_key",
          userId: "user_id",
          deviceType: "device_type",
          backedUp: "backed_up",
          createdAt: "created_at",
          credentialID: "credential_id",
        },
      },
    },
  });
}
