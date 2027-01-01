// https://nuxt.com/docs/api/configuration/nuxt-config
import { writeLocalConfig } from "../../scripts/lib/wrangler.ts";

/** Asks search engines not to list a page; crawlers read it on any response. */
const noindex = { "x-robots-tag": "noindex" };

export default defineNuxtConfig({
  compatibilityDate: "2026-12-01",
  devtools: { enabled: true },
  runtimeConfig: {
    public: {
      // The canonical origin: pages' rel=canonical, and links and UIDs in
      // feeds, whichever host served them. Override with NUXT_PUBLIC_SITE_URL.
      siteUrl: "https://openminutesproject.org",
      // The zone admin pages show times in: the operator's, not a body's.
      // Override with NUXT_PUBLIC_ADMIN_TIME_ZONE.
      adminTimeZone: "America/Los_Angeles",
    },
  },
  css: ["~/assets/css/main.css"],
  experimental: {
    // In-app navigation cross-fades the viewport in place
    // (styles in main.css). Nuxt skips it when the device asks for reduced
    // motion; full page loads use CSS cross-document transitions instead.
    viewTransition: true,
  },
  // Rendering: every page is rendered on the Worker, because each depends on
  // the request (the visitor's locale, theme and sign-in) and meeting data
  // changes through the day. Anonymous visitors' public pages and data are
  // then kept in Cloudflare's edge cache and served stale while revalidating
  // (`server/utils/edge-cache.ts`); Nuxt's own `swr`/`isr` rules would cache
  // one locale and theme for everyone, so they're not used. These rules only
  // keep private and form pages out of search engines (robots.txt also asks).
  routeRules: {
    "/account/**": { headers: noindex },
    "/favorites/**": {
      headers: { ...noindex, "cache-control": "private, no-store" },
    },
    "/searches/**": {
      headers: { ...noindex, "cache-control": "private, no-store" },
    },
    // The admin console's rail of sections (issue #144). Signing in keeps the
    // public layout: there is no console to show yet.
    "/admin": { headers: noindex, appLayout: "admin" },
    "/admin/**": { headers: noindex, appLayout: "admin" },
    "/admin/sign-in": { headers: noindex, appLayout: "default" },
    "/review": { headers: noindex, appLayout: "admin" },
    "/review/**": { headers: noindex, appLayout: "admin" },
    "/saved/**": {
      headers: { ...noindex, "cache-control": "private, no-store" },
    },
    "/sign-in/**": { headers: noindex },
    "/subscriptions/**": { headers: noindex },
    "/request-tracking": { headers: noindex },
    "/report": { headers: noindex },
    "/**/suggest": { headers: noindex },
  },
  app: {
    head: {
      htmlAttrs: { lang: "en" },
    },
  },
  nitro: {
    // Preserve the metadata polyfill imported by WebAuthn’s X.509 library.
    moduleSideEffects: ["reflect-metadata"],
    // Builds a Workers module (`.output/server/index.mjs`) plus static assets
    // (`.output/public`), which `workers/web` deploys.
    preset: "cloudflare_module",
    cloudflare: {
      nodeCompat: true,
      // The same local data as `cf dev` in `workers/web`.
      dev: {
        // Nitro emulates bindings like D1 from a Wrangler config.
        configPath: writeLocalConfig(),
        persistDir: "../../workers/web/.cloudflare/state/v3",
      },
    },
    typescript: {
      tsConfig: {
        compilerOptions: {
          // Workers globals (D1Database, Fetcher…) for server code only.
          types: ["@cloudflare/workers-types"],
        },
      },
    },
  },
  typescript: {
    strict: true,
  },
});
