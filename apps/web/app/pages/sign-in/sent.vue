<script setup lang="ts">
const route = useRoute();
const next = computed(() => safeNext(route.query.next));

useHead({
  title: "Check your email",
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <PageHeading title="Check your email" />
  <p>
    If that address can sign in here, we've sent it a link. It works once, for
    15 minutes.
  </p>
  <p>
    No email? Check your spam folder, or
    <NuxtLink :to="{ path: '/sign-in', query: { next } }"
      >ask for another link</NuxtLink
    >.
  </p>
</template>
