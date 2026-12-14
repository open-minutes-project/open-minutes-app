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
  link: [{ rel: "canonical", href: () => `${siteUrl}${route.path}` }],
  meta: [{ property: "og:site_name", content: siteName }],
});
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
