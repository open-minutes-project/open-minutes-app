import { isPlaceholderEmail, type Db } from "@pma/db";
import { magicLink } from "better-auth/plugins";

import type { AuthConfig } from "./config.ts";

/** How long an emailed sign-in link works, in seconds. */
export const SIGN_IN_LINK_SECONDS = 15 * 60;

/**
 * The role an address belongs to.
 * @param db The database.
 * @param email The address, as typed.
 * @returns The stored role; undefined when there's no such account.
 */
async function roleAt(db: Db, email: string): Promise<string | undefined> {
  const user = await db
    .selectFrom("auth_user")
    .select("role")
    .where("email", "=", email.trim().toLowerCase())
    .executeTakeFirst();
  return user?.role;
}

/**
 * Email-link sign-in for accounts with an address (ADR 0012). It creates a
 * reader for a new address only until passkey accounts open (ADR 0026).
 * @param config Where to send links, and whether sign-ups are open.
 * @returns The Better Auth plugin.
 */
export function signInLinks(config: AuthConfig) {
  return magicLink({
    expiresIn: SIGN_IN_LINK_SECONDS,
    storeToken: "hashed",
    disableSignUp: config.signUpsOpen === true,
    // Per IP; per-address limits are up to `sendSignInLink`.
    rateLimit: { window: 60 * 60, max: 10 },
    sendMagicLink: async ({ email, token, url }, ctx) => {
      if (!config.sendSignInLink) {
        throw new Error("Sign-in links aren't configured");
      }
      // Each refusal answers as if sent, so the form reveals nothing.
      if (isPlaceholderEmail(email)) return;
      const role = await roleAt(config.db, email);
      // Admins sign in with a password and second factor; an emailed link
      // would skip both.
      if (role === "admin") return;
      // The link couldn't sign in to anything.
      if (role === undefined && config.signUpsOpen) return;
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
