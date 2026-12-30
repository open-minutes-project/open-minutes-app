<script setup lang="ts">
const route = useRoute();
const next = computed(() => safeNext(route.query.next));
const code = ref("");
const error = ref("");
const pending = ref(false);

useHead({
  title: "Use a recovery code",
  meta: [{ name: "robots", content: "noindex" }],
});

/** Signs in with the code, then opens the page asked for. */
async function signIn(): Promise<void> {
  pending.value = true;
  error.value = "";
  try {
    await $fetch("/api/auth/sign-in/recovery-code", {
      method: "POST",
      body: { code: code.value },
    });
    openAs(next.value);
  } catch (caught) {
    const status = failedStatus(caught);
    error.value =
      status === 429
        ? "Too many codes were tried. Wait 15 minutes and try again."
        : status === 401
          ? "That code doesn't work. Check it and try again."
          : "Sign-in isn't working right now. Try again later.";
    pending.value = false;
  }
}
</script>

<template>
  <PageHeading title="Use a recovery code">
    <p>
      Enter the 25-character code you saved. Spaces and hyphens don't matter.
    </p>
  </PageHeading>
  <form class="card card--form" method="post" @submit.prevent="signIn">
    <FormField label="Recovery code" :error="error || undefined">
      <template #default="field">
        <input
          :id="field.id"
          v-model="code"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          required
          :aria-invalid="field.invalid"
          :aria-describedby="field.describedby"
        />
      </template>
    </FormField>
    <noscript>
      <p>Signing in with a code needs JavaScript.</p>
    </noscript>
    <button type="submit" class="button" :disabled="pending">Sign in</button>
  </form>
  <p>
    <NuxtLink :to="{ path: '/sign-in', query: { next } }"
      >Sign in another way</NuxtLink
    >
  </p>
</template>
