<script setup lang="ts">
useHead({
  title: "Check your email",
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <PageHeading title="Check your email" />
  <p>
    We've sent a sign-in link to that address. It works once, for 15 minutes.
  </p>
  <p>
    No email? Check your spam folder, or
    <NuxtLink to="/sign-in">ask for another link</NuxtLink>.
  </p>
</template>
