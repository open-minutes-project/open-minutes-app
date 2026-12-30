import type { Db } from "@pma/db";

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
   * Emails someone their sign-in link (ADR 0012). Without it, sign-in links
   * are refused.
   */
  sendSignInLink?: SendSignInLink;
  /**
   * Whether anyone may create an account with a passkey or a recovery code
   * (ADR 0026). While they may, an emailed link signs in only to an account
   * that exists; otherwise the first link to an address creates one.
   */
  signUpsOpen?: boolean;
  /** Validate table mappings in development only. Tests check migrations separately. */
  validateSchema?: boolean;
}
