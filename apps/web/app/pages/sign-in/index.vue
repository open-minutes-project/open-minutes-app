<script setup lang="ts">
const route = useRoute();
const next = computed(() => safeNext(route.query.next));
const purpose = computed(() => signInPurpose(next.value));
const title = computed(() =>
  purpose.value ? `Sign in to ${purpose.value}` : "Sign in",
);
const { data: options } = await useFetch("/api/sign-in-options");
const siteKey = computed(() => options.value?.siteKey ?? null);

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
});
</script>

<template>
  <PageHeading :title="title">
    <p v-if="options?.signUpsOpen">
      An account lets you save favorites and searches, report problems and
      request tracking. We never ask for your name or an email address.
    </p>
    <p v-else-if="purpose">
      We'll email you a link to sign in, and it opens the page you asked for.
      There's no password.
    </p>
    <p v-else>
      We'll email you a link to sign in. There's no password. Signing in lets
      you
      <template v-if="emailSignUpsOpen">
        see all your email updates in one place and
      </template>
      save favorite public bodies and searches, and report problems on pages.
    </p>
  </PageHeading>
  <StatusNotice v-if="route.query.again" title="Sign in again to continue">
    <p>
      Downloading or deleting your account, or changing how you sign in, takes a
      sign-in from the last 10 minutes.
    </p>
  </StatusNotice>
  <template v-if="options?.signUpsOpen">
    <PasskeySignIn :next="next">
      <NuxtLink
        class="button"
        :to="{ path: '/sign-in/create', query: { next } }"
        >Create an account</NuxtLink
      >
    </PasskeySignIn>
    <h2>If your account has an email address</h2>
    <p>We'll email you a link to sign in.</p>
    <EmailLinkForm :next="next" :error="error" :site-key="siteKey" />
  </template>
  <template v-else>
    <EmailLinkForm :next="next" :error="error" :site-key="siteKey" />
    <h2>If you added a passkey or a recovery code</h2>
    <PasskeySignIn :next="next" />
  </template>
  <p class="text-muted">
    Site admins:
    <NuxtLink to="/admin/sign-in">sign in with a password</NuxtLink>.
  </p>
</template>
