/**
 * The web app's Worker. It has a folder of its own because `cf` builds a Nuxt
 * project with Nuxt's Vite server builder, which doesn't support `server/`
 * routes. From here it bundles what `nuxt build` made in `apps/web/.output`
 * instead.
 *
 * `pnpm deploy:web` deploys it (docs/deployment.md), not `cf deploy` alone.
 */
import { bindings, defineConfig } from "cf/config";

import { databaseId, newSecrets } from "../deploy-settings.ts";

export default defineConfig({
  worker: {
    name: "public-meetings",
    // Built by `nuxt build` (Nitro's cloudflare_module preset).
    entrypoint: "../../apps/web/.output/server/index.mjs",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    // Served on the project's domain (a zone in the same Cloudflare account); a
    // deploy creates the Custom Domains and their DNS records. The deploy token
    // needs "Workers Routes: Edit" on that zone. workers.dev stays on, so the
    // old URL keeps working; pages name the domain as canonical.
    domains: ["openminutesproject.org", "www.openminutesproject.org"],
    workersDev: true,
    // Run the Worker near D1 rather than near the visitor: a page makes many
    // sequential queries, and from far-away data centers each one crossed the
    // continent or an ocean (meeting pages took 0.1 s from Newark, 1.9 s from
    // Portland, 2.2-2.6 s from Europe). Placement can take ~15 minutes to
    // settle after a deploy. Static assets are still served from the visitor's
    // edge.
    placement: { mode: "smart" },
    observability: {
      enabled: true,
      // Spans for each D1 query and outgoing call, so a slow page shows where
      // its time went. A tenth of requests is plenty to read from.
      traces: { enabled: true, headSamplingRate: 0.1 },
    },
    env: {
      // Declared here because Workers with static assets don't inject it.
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: "public-meetings", id: databaseId }),
      // Cloudflare Email Service, for subscription confirmations. Locally,
      // emails are logged instead of sent.
      EMAIL: bindings.sendEmail({}),
      // Manual imports from the admin API, and test notifications; the ingest
      // Worker consumes both.
      IMPORT_QUEUE: bindings.queue({ name: "public-meetings-imports" }),
      PUSH_QUEUE: bindings.queue({ name: "public-meetings-notifications" }),
      // The ingest Worker's PluginService, for the admin plugin editor: it runs
      // plugin code in sandboxes. scripts/deploy.ts deploys ingest before the
      // first web release; later releases deploy web first so its API
      // understands new jobs.
      INGEST: bindings.worker({
        worker: "public-meetings-ingest",
        exportName: "PluginService",
      }),
      // Whether admins must have a second factor (ADR 0024). "enroll" lets an
      // admin without one in and asks them to set it up
      // (docs/administration.md).
      ADMIN_MFA: bindings.text("required"),
      // "open" lets anyone create an account with a passkey or a recovery code
      // (ADR 0026). Anything else closes it again without locking anyone out.
      ACCOUNT_SIGN_UPS: bindings.text("open"),
      // On the domain onboarded in Email Service
      // (docs/research/email-provider.md).
      NOTICES_FROM: bindings.text("meetings@notify.openminutesproject.org"),
      // Mirrors the ingest Worker's Whisper budget, so /admin can show usage
      // against the same limits and current budget-stop reason.
      TRANSCRIBE_DAY_MINUTES: bindings.text("150"),
      TRANSCRIBE_MONTH_MINUTES: bindings.text("4500"),
      ...Object.fromEntries(
        newSecrets.map((name) => [name, bindings.secret()]),
      ),
    },
  },
});
