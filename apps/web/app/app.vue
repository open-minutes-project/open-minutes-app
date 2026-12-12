<script setup lang="ts">
const siteName = "Public Meetings";

useHead({
  titleTemplate: (title) =>
    title && title !== siteName ? `${title} | ${siteName}` : siteName,
});
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
