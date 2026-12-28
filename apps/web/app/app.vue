<script setup lang="ts">
const { siteUrl } = useRuntimeConfig().public;
const route = useRoute();
const canonical = computed(() => `${siteUrl}${route.path}`);

/** Pages without their own description use this one. */
const description =
  "Agendas, minutes, recordings and transcripts of public meetings, from city councils to school boards, to search, read and follow.";

useSiteHead();
useHead({ link: [{ rel: "canonical", href: canonical }] });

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
  ogImageAlt: `${siteName}. What did they decide? Agendas, minutes, recordings and transcripts of public meetings.`,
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
