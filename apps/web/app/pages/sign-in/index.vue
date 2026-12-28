<script setup lang="ts">
const route = useRoute();
const next = computed(() => safeNext(route.query.next));
const purpose = computed(() => signInPurpose(next.value));
const title = computed(() =>
  purpose.value ? `Sign in to ${purpose.value}` : "Sign in",
);
const { data: turnstile } = await useFetch("/api/turnstile");
const siteKey = computed(() => turnstile.value?.siteKey ?? null);

const messages: Record<string, string> = {
  email: "Enter an email address, such as name@example.com.",
  limit: "Too many sign-in links were asked for. Wait an hour and try again.",
  unavailable: "Sign-in isn't working right now. Try again later.",
  link: "That sign-in link has expired or was already used. Ask for a new one.",
  check: "The check that you're not a bot didn't finish. Try again.",
};

/** Better Auth names a bad link in its own codes, such as `INVALID_TOKEN`. */
const error = computed(() => {
  const code = String(route.query.error ?? "");
  return code ? (messages[code] ?? messages.link) : undefined;
});

useHead({
  title: () => title.value,
  meta: [{ name: "robots", content: "noindex" }],
  // Cloudflare Turnstile, only when it's set up (ADR 0012).
  script: () =>
    siteKey.value
      ? [
          {
            src: "https://challenges.cloudflare.com/turnstile/v0/api.js",
            async: true,
            defer: true,
          },
        ]
      : [],
});
</script>

<template>
  <PageHeading :title="title">
    <p v-if="purpose">
      We'll email you a link to sign in, and it opens the form you asked for.
      There's no password.
    </p>
    <p v-else>
      We'll email you a link to sign in. There's no password. Signing in lets
      you
      <template v-if="emailSignUpsOpen">
        see all your email updates in one place and
      </template>
      report problems on pages.
    </p>
  </PageHeading>
  <form class="card card--form" action="/sign-in/link" method="post">
    <input type="hidden" name="next" :value="next" />
    <FormField
      label="Email address"
      :hint="
        emailSignUpsOpen
          ? 'Use the address you get email updates at, if you have any. We never show or share it.'
          : 'We never show or share it.'
      "
      :error="error"
    >
      <template #default="field">
        <input
          :id="field.id"
          name="email"
          type="email"
          autocomplete="email"
          required
          :aria-invalid="field.invalid"
          :aria-describedby="field.describedby"
        />
      </template>
    </FormField>
    <template v-if="siteKey">
      <div class="cf-turnstile" :data-sitekey="siteKey" data-theme="auto" />
      <noscript>
        <p>
          Signing in needs JavaScript, for a quick check that you're not a bot.
        </p>
      </noscript>
    </template>
    <button type="submit" class="button">Email me a link</button>
  </form>
  <p class="text-muted">
    Site admins:
    <NuxtLink to="/admin/sign-in">sign in with a password</NuxtLink>.
  </p>
</template>

<style scoped>
/* The same room as below a form field. */
.cf-turnstile {
  margin-bottom: var(--space-3);
}
</style>
