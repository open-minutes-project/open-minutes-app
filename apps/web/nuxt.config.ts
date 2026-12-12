// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2026-12-01",
  devtools: { enabled: true },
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
