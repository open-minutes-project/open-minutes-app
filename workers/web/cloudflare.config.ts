/**
 * The web app's Worker, for the `cf` CLI. It has a folder of its own because
 * `cf` builds a Nuxt project with Nuxt's Vite server builder, which doesn't
 * support `server/` routes. From here it bundles what `nuxt build` made in
 * `apps/web/.output` instead.
 *
 * Deploys still read `apps/web/wrangler.jsonc`, which also explains the
 * settings. Change both together; `scripts/lib/cf-config.test.ts` compares
 * them (issue #107).
 */
import { bindings, defineConfig } from "cf/config";

import { LOCAL_DATABASE_ID } from "../local-database.ts";

export default defineConfig({
  worker: {
    name: "public-meetings",
    entrypoint: "../../apps/web/.output/server/index.mjs",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    domains: ["openminutesproject.org", "www.openminutesproject.org"],
    workersDev: true,
    placement: { mode: "smart" },
    observability: {
      enabled: true,
      traces: { enabled: true, headSamplingRate: 0.1 },
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: "public-meetings", id: LOCAL_DATABASE_ID }),
      EMAIL: bindings.sendEmail({}),
      IMPORT_QUEUE: bindings.queue({ name: "public-meetings-imports" }),
      PUSH_QUEUE: bindings.queue({ name: "public-meetings-notifications" }),
      INGEST: bindings.worker({
        worker: "public-meetings-ingest",
        exportName: "PluginService",
      }),
      ADMIN_MFA: bindings.text("required"),
      ACCOUNT_SIGN_UPS: bindings.text("open"),
      NOTICES_FROM: bindings.text("meetings@notify.openminutesproject.org"),
      TRANSCRIBE_DAY_MINUTES: bindings.text("150"),
      TRANSCRIBE_MONTH_MINUTES: bindings.text("4500"),
    },
  },
});
