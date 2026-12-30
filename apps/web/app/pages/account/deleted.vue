<script setup lang="ts">
useHead({
  title: "Your account is deleted",
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <PageHeading title="Your account is deleted">
    <p>You're signed out everywhere, and your old ways to sign in are gone.</p>
  </PageHeading>
  <p>
    If you used a passkey, your device or password manager may still list it. It
    no longer works here, so you can remove it there.
  </p>
  <p>
    You can still read everything on this site without an account.
    <NuxtLink to="/">Go to the home page</NuxtLink>.
  </p>
</template>
