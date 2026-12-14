import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["**/*.{test,spec}.?(c|m)[jt]s?(x)"],
    // Playwright owns e2e/; the plugins repository tests itself.
    exclude: [
      "**/node_modules/**",
      "**/.output/**",
      "**/.nuxt/**",
      "e2e/**",
      "plugins/**",
    ],
    passWithNoTests: true,
  },
});
