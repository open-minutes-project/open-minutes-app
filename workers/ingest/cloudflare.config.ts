/**
 * The ingest Worker, for the `cf` CLI.
 *
 * Deploys still read `wrangler.jsonc`, which also explains the settings.
 * Change both together; `scripts/lib/cf-config.test.ts` compares them (issue
 * #107). The vendor tunnel (ADR 0023) isn't here yet: `scripts/deploy.ts`
 * adds it.
 */
import { bindings, defineConfig, exports, triggers } from "cf/config";

import { LOCAL_DATABASE_ID } from "../local-database.ts";

export default defineConfig({
  worker: {
    name: "public-meetings-ingest",
    entrypoint: "src/index.ts",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    observability: { enabled: true },
    limits: { cpuMs: 300_000 },
    triggers: [
      triggers.scheduled({ schedule: "0 0,4,12,18 * * *" }),
      triggers.scheduled({ schedule: "30 * * * *" }),
      triggers.queue({
        name: "public-meetings-imports",
        maxBatchSize: 1,
        maxConcurrency: 1,
        maxRetries: 3,
      }),
      triggers.queue({
        name: "public-meetings-notifications",
        maxBatchSize: 10,
        maxBatchTimeout: 2,
        maxRetries: 5,
      }),
    ],
    env: {
      AI: bindings.ai({}),
      DB: bindings.d1({ name: "public-meetings", id: LOCAL_DATABASE_ID }),
      EMAIL: bindings.sendEmail({}),
      IMPORT_QUEUE: bindings.queue({ name: "public-meetings-imports" }),
      PUSH_QUEUE: bindings.queue({ name: "public-meetings-notifications" }),
      LOADER: bindings.workerLoader(),
      RAW: bindings.r2({ name: "public-meetings-raw" }),
      TRANSCRIBE: bindings.workflow({
        name: "public-meetings-transcribe",
        worker: "public-meetings-ingest",
        exportName: "TranscribeWorkflow",
      }),
      SITE_URL: bindings.text("https://openminutesproject.org"),
      ALERTS_FROM: bindings.text("alerts@notify.openminutesproject.org"),
      NOTICES_FROM: bindings.text("meetings@notify.openminutesproject.org"),
      TRANSCRIBE_DAY_MINUTES: bindings.text("150"),
      TRANSCRIBE_MONTH_MINUTES: bindings.text("4500"),
      PLUGIN_SANDBOX: bindings.text("on"),
    },
    // Shares its instances with the workflow Wrangler deployed under this name.
    exports: {
      TranscribeWorkflow: exports.workflow({
        name: "public-meetings-transcribe",
      }),
    },
  },
});
