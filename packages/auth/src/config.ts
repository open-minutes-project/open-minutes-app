import type { Db } from "@pma/db";

/** Settings that differ between local, test, and production. */
export interface AuthConfig {
  /** The app's database. Better Auth's tables live beside the app's own. */
  db: Db;
  /** Signs session cookies. At least 32 characters; a Worker secret in prod. */
  secret: string;
  /** The site's origin, such as `https://example.org`. */
  baseURL: string;
  /**
   * Whether anyone may create an account with a passkey or a recovery code
   * (ADR 0026). People who already have one can sign in either way.
   */
  signUpsOpen?: boolean;
  /** Validate table mappings in development only. Tests check migrations separately. */
  validateSchema?: boolean;
}
