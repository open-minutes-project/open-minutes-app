<script setup lang="ts">
const siteName = "Open Minutes Project";
const { siteUrl } = useRuntimeConfig().public;
const route = useRoute();
const theme = useTheme();
const canonical = computed(() => `${siteUrl}${route.path}`);

/** Pages without their own description use this one. */
const description =
  "Agendas, minutes, recordings and transcripts of public meetings, from city councils to school boards, to search, read and follow.";

useHead({
  htmlAttrs: {
    "data-theme": () => (theme.value === "system" ? undefined : theme.value),
  },
  titleTemplate: (title) =>
    title && title !== siteName ? `${title} | ${siteName}` : siteName,
  link: [
    { rel: "canonical", href: canonical },
    // Drawn by `pnpm icons` (scripts/icons.ts).
    { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
    { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    { rel: "manifest", href: "/site.webmanifest" },
  ],
  meta: [
    // The header's highlighter yellow, which stays yellow in dark mode.
    { name: "theme-color", content: "#ffd52e" },
  ],
});

// Link previews and search results. Pages set their own description (and
// `ogType`); the title follows each page's `title` through `%s`.
useSeoMeta({
  description,
  ogTitle: "%s",
  ogDescription: description,
  ogSiteName: siteName,
  ogType: "website",
  ogUrl: canonical,
  // Drawn by `pnpm icons` (scripts/icons.ts).
  ogImage: `${siteUrl}/og-image.png`,
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: `${siteName}: public meeting records, searchable`,
  twitterCard: "summary_large_image",
});
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <ClientOnly>
    <NuxtRouteAnnouncer atomic />
  </ClientOnly>
</template>
