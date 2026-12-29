import { passkey } from "@better-auth/passkey";
import {
  APIError,
  getSessionFromCtx,
  type createAuthMiddleware,
} from "better-auth/api";

import {
  assuranceNeed,
  isFresh,
  type AssuredUser,
  type SessionProof,
} from "./assurance.ts";
import { can } from "./roles.ts";

/**
 * Only sign-in is public. Managing credentials requires an enrolled admin,
 * with recent verification for changes (ADR 0024).
 * @param ctx The Better Auth request.
 * @returns Nothing; throws if access is refused.
 */
export async function guardPasskeys(
  ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0],
): Promise<void> {
  if (
    ctx.path === "/passkey/generate-authenticate-options" ||
    ctx.path === "/passkey/verify-authentication"
  )
    return;
  const current = await getSessionFromCtx<AssuredUser, SessionProof>(ctx);
  if (!current) throw new APIError("UNAUTHORIZED");
  const { user, session } = current;
  const now = new Date();
  if (
    !can(user, "admin:tools") ||
    assuranceNeed(user, session, "required", now)
  ) {
    throw new APIError("FORBIDDEN");
  }
  if (
    ctx.path !== "/passkey/list-user-passkeys" &&
    !isFresh(user, session, "required", now)
  ) {
    throw new APIError("FORBIDDEN", {
      code: "FRESH_CODE_NEEDED",
      message: "Verify again to manage passkeys",
    });
  }
}

/**
 * Require device verification for both registration and passwordless sign-in.
 * @param site The origin serving the admin pages.
 * @returns The Better Auth passkey plugin.
 */
export function adminPasskeys(site: URL) {
  return passkey({
    rpID: site.hostname,
    origin: site.origin,
    rpName: "Open Minutes Project",
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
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
