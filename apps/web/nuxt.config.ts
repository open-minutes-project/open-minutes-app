// https://nuxt.com/docs/api/configuration/nuxt-config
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
  app: {
    head: {
      htmlAttrs: { lang: "en" },
    },
  },
  nitro: {
    // Builds a Workers module (`.output/server/index.mjs`) plus static assets
    // (`.output/public`); `wrangler.jsonc` points `wrangler deploy` at both.
    // In `nuxt dev`, Nitro reads the same config to emulate bindings like D1.
    preset: "cloudflare_module",
    cloudflare: {
      nodeCompat: true,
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
