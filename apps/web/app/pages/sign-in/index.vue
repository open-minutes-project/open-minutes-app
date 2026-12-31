<script setup lang="ts">
const route = useRoute();
const next = computed(() => safeNext(route.query.next));
const purpose = computed(() => signInPurpose(next.value));
const title = computed(() =>
  purpose.value ? `Sign in to ${purpose.value}` : "Sign in",
);
const { data: options } = await useFetch("/api/sign-in-options");

useHead({
  title: () => title.value,
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <PageHeading :title="title">
    <p v-if="options?.signUpsOpen">
      An account lets you save favorites, meetings and searches, report problems
      and request tracking. We never ask for your name or an email address.
    </p>
    <p v-else>
      New accounts aren't open yet. If you have one, sign in with your passkey
      or recovery code.
    </p>
  </PageHeading>
  <StatusNotice v-if="route.query.again" title="Sign in again to continue">
    <p>
      Downloading or deleting your account, or changing how you sign in, takes a
      sign-in from the last 10 minutes.
    </p>
  </StatusNotice>
  <PasskeySignIn :next="next">
    <NuxtLink
      v-if="options?.signUpsOpen"
      class="button"
      :to="{ path: '/sign-in/create', query: { next } }"
      >Create an account</NuxtLink
    >
  </PasskeySignIn>
  <p class="text-muted">
    Site admins:
    <NuxtLink to="/admin/sign-in">sign in with a password</NuxtLink>.
  </p>
</template>
