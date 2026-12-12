/** Bindings declared in `wrangler.jsonc`. */
export interface CloudflareEnv {
  ASSETS: Fetcher;
  DB: D1Database;
}

declare module "h3" {
  interface H3EventContext {
    cloudflare?: {
      env: CloudflareEnv;
      context: ExecutionContext;
    };
  }
}
