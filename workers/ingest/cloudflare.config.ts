/**
 * The ingest Worker. `pnpm deploy:web` deploys it with the web app's
 * (docs/deployment.md), not `cf deploy` alone.
 */
import { bindings, defineConfig, exports, triggers } from "cf/config";

import { databaseId, newSecrets, tunnelId } from "../deploy-settings.ts";

export default defineConfig({
  worker: {
    name: "public-meetings-ingest",
    entrypoint: "src/index.ts",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    observability: { enabled: true },
    // A first run backfills a source's history; parsing pages takes CPU.
    limits: { cpuMs: 300_000 },
    triggers: [
      // Queues one import per enabled source four times a day (UTC), avoiding
      // BoardBook's midnight to 5 a.m. Central maintenance window, and re-checks
      // published links at half past every hour (src/links.ts). The admin
      // Schedule page reads these from packages/db/src/schedules.ts, and a test
      // keeps the two in step.
      triggers.scheduled({ schedule: "0 0,4,12,18 * * *" }),
      triggers.scheduled({ schedule: "30 * * * *" }),
      // Imports run one at a time so sources see polite traffic.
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
      // Workers AI, for Whisper. The `cohere-api` transcription engine also
      // needs the COHERE_API_KEY secret (`cf workers secrets update`).
      AI: bindings.ai({}),
      DB: bindings.d1({ name: "public-meetings", id: databaseId }),
      // Cloudflare Email Service, for failure alerts to the admins and notices to
      // subscribers. Locally, emails are logged instead of sent.
      EMAIL: bindings.sendEmail({}),
      IMPORT_QUEUE: bindings.queue({ name: "public-meetings-imports" }),
      PUSH_QUEUE: bindings.queue({ name: "public-meetings-notifications" }),
      // Plugin sandboxes (Dynamic Workers, open beta): plugin code saved in the
      // admin editor or built from plugins/ runs here, its network going through
      // PoliteGateway (src/entrypoints.ts).
      LOADER: bindings.workerLoader(),
      // Raw payloads. No copies of documents or media are kept (ADR 0013).
      RAW: bindings.r2({ name: "public-meetings-raw" }),
      // One instance per recording: a step per chunk of audio, then the save.
      TRANSCRIBE: bindings.workflow({
        name: "public-meetings-transcribe",
        worker: "public-meetings-ingest",
        exportName: "TranscribeWorkflow",
      }),
      SITE_URL: bindings.text("https://openminutesproject.org"),
      // On the domain onboarded in Email Service
      // (docs/research/email-provider.md).
      ALERTS_FROM: bindings.text("alerts@notify.openminutesproject.org"),
      NOTICES_FROM: bindings.text("meetings@notify.openminutesproject.org"),
      // Whisper budget, in audio minutes. Workers AI's free allocation covers
      // about 214 Whisper minutes a day, so 150 a day costs nothing; new jobs stop
      // at 90% of the monthly cap.
      TRANSCRIBE_DAY_MINUTES: bindings.text("150"),
      TRANSCRIBE_MONTH_MINUTES: bindings.text("4500"),
      // "off" runs plugins in this Worker instead of in sandboxes.
      PLUGIN_SANDBOX: bindings.text("on"),
      // Only when a deploy sets the variable (ADR 0023).
      ...(tunnelId && { VENDOR_TUNNEL: bindings.vpcNetwork({ tunnelId }) }),
      ...Object.fromEntries(
        newSecrets.map((name) => [name, bindings.secret()]),
      ),
    },
    // Renaming the workflow would start a new one without its instances.
    exports: {
      TranscribeWorkflow: exports.workflow({
        name: "public-meetings-transcribe",
      }),
    },
  },
});
