import type { SessionUser } from "@pma/auth";
import type { BackfillChunkMessage } from "@pma/db";
import type { PluginServiceRpc } from "@pma/plugins";

import type { SignIn } from "./utils/auth";

/**
 * What the web app queues for the ingest Worker: an import of one source, or
 * one of its scheduled jobs run now. Mirrors `ImportMessage` in
 * `workers/ingest/src/index.ts`.
 */
export type IngestMessage =
  | { sourceId: string; trigger: "manual"; jobRunId: string }
  | BackfillChunkMessage
  | { kind: "hourly"; jobRunId: string }
  | { kind: "captions"; jobRunId: string }
  | { kind: "transcription"; meetingId: string; jobRunId: string };

/** Bindings declared in `workers/web/cloudflare.config.ts`, plus Worker secrets. */
export interface CloudflareEnv {
  ASSETS: Fetcher;
  DB: D1Database;
  /** Queues imports for the ingest Worker (`workers/ingest`). */
  IMPORT_QUEUE: Queue<IngestMessage>;
  /**
   * Queues a test notification for one device. Mirrors `PushMessage` in
   * `workers/ingest/src/push-send.ts`.
   */
  PUSH_QUEUE?: Queue<{ kind: "test"; deviceId: string }>;
  /**
   * The ingest Worker's `PluginService`: runs plugin code in sandboxes for
   * the admin plugin editor. Absent when the ingest Worker isn't running
   * (local development).
   */
  INGEST?: PluginServiceRpc;
  /** Cloudflare Email Service, for subscription confirmations. */
  EMAIL?: SendEmail;
  /** The address subscription email comes from. */
  NOTICES_FROM?: string;
  /** Whisper audio minutes per UTC day, from `cloudflare.config.ts`. */
  TRANSCRIBE_DAY_MINUTES?: string;
  /** Whisper audio minutes per month, from `cloudflare.config.ts`. */
  TRANSCRIBE_MONTH_MINUTES?: string;
  /**
   * `enroll` while admins may still work without a second factor; anything
   * else, or nothing, requires one (ADR 0024). From `cloudflare.config.ts`.
   */
  ADMIN_MFA?: string;
  /**
   * `open` lets anyone create an account without an email address; anything
   * else, or nothing, doesn't (ADR 0026). From `cloudflare.config.ts`.
   */
  ACCOUNT_SIGN_UPS?: string;
  /**
   * Signs session cookies. A Worker secret in production (set by
   * `scripts/deploy.ts`); `.dev.vars` locally.
   */
  BETTER_AUTH_SECRET?: string;
  /**
   * The sign-in form's Turnstile widget (ADR 0012), set by
   * `scripts/deploy.ts` as secrets. Without them, creating an account has no bot check.
   */
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  /**
   * "1" only on the e2e server, where tests can sign in as anyone
   * (`server/api/e2e/`). Never set in production.
   */
  E2E_OUTBOX?: string;
}

declare module "h3" {
  interface H3EventContext {
    cloudflare?: {
      env: CloudflareEnv;
      context: ExecutionContext;
    };
    /** Cloudflare's details of the request, such as its estimated location. */
    cf?: IncomingRequestCfProperties;
    /** Set by `server/middleware/admin.ts` on `/api/admin/` requests. */
    admin?: SessionUser;
    /** The sign-in, once `getSignIn` has looked; null if none. */
    signIn?: SignIn | null;
  }
}
