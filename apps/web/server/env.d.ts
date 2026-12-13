import type { SessionUser } from "@pma/auth";

/** Bindings declared in `wrangler.jsonc`, plus Worker secrets. */
export interface CloudflareEnv {
  ASSETS: Fetcher;
  DB: D1Database;
  /** Cached copies of artifacts' documents, written by the ingest Worker. */
  DOCUMENTS: R2Bucket;
  /** Queues imports for the ingest Worker (`workers/ingest`). */
  IMPORT_QUEUE: Queue<{ sourceId: string; trigger: "manual" }>;
  /** Cloudflare Email Service, for subscription confirmations. */
  EMAIL?: SendEmail;
  /** The address subscription email comes from. */
  NOTICES_FROM?: string;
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
