<script setup lang="ts">
const siteName = "Open Minutes Project";
const { siteUrl } = useRuntimeConfig().public;
const route = useRoute();
const theme = useTheme();

useHead({
  htmlAttrs: {
    "data-theme": () => (theme.value === "system" ? undefined : theme.value),
  },
  titleTemplate: (title) =>
    title && title !== siteName ? `${title} | ${siteName}` : siteName,
  link: [
    { rel: "canonical", href: () => `${siteUrl}${route.path}` },
    // Drawn by `pnpm icons` (scripts/icons.ts).
    { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
    { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    { rel: "manifest", href: "/site.webmanifest" },
  ],
  meta: [
    { property: "og:site_name", content: siteName },
    // The header's highlighter yellow, which stays yellow in dark mode.
    { name: "theme-color", content: "#ffd52e" },
  ],
});
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
