import type { SessionUser } from "@pma/auth";

/** Bindings declared in `wrangler.jsonc`, plus Worker secrets. */
export interface CloudflareEnv {
  ASSETS: Fetcher;
  DB: D1Database;
  /**
   * Signs session cookies. A Worker secret in production (set by
   * `scripts/deploy.ts`); `.dev.vars` locally.
   */
  BETTER_AUTH_SECRET?: string;
}

declare module "h3" {
  interface H3EventContext {
    cloudflare?: {
      env: CloudflareEnv;
      context: ExecutionContext;
    };
    /** Set by `server/middleware/admin.ts` on `/api/admin/` requests. */
    admin?: SessionUser;
  }
}
