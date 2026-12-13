<script setup lang="ts">
const route = useRoute();
const token = computed(() => String(route.query.token ?? ""));

useHead({
  title: "Sign in",
  meta: [
    { name: "robots", content: "noindex" },
    // Keeps the token out of links followed from this page.
    { name: "referrer", content: "no-referrer" },
  ],
});
</script>

<template>
  <PageHeading title="Sign in">
    <p>
      Press the button to finish signing in. (This step stops email scanners
      from using your link before you do.)
    </p>
  </PageHeading>
  <!-- A GET form: Better Auth's link check signs in and redirects. -->
  <form action="/api/auth/magic-link/verify" method="get">
    <input type="hidden" name="token" :value="token" />
    <input type="hidden" name="callbackURL" value="/account" />
    <input type="hidden" name="newUserCallbackURL" value="/account" />
    <input type="hidden" name="errorCallbackURL" value="/sign-in?error=link" />
    <button type="submit" class="button">Sign in</button>
  </form>
</template>
