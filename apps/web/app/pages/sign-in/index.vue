<script setup lang="ts">
const route = useRoute();
const next = computed(() => String(route.query.next ?? "/account"));
const error = computed(() => String(route.query.error ?? ""));

const messages: Record<string, string> = {
  email: "Enter an email address, such as name@example.com.",
  limit: "Too many sign-in links were asked for. Wait an hour and try again.",
  unavailable: "Sign-in isn't working right now. Try again later.",
  link: "That sign-in link has expired or was already used. Ask for a new one.",
};

useHead({
  title: "Sign in",
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <PageHeading title="Sign in">
    <p>
      We'll email you a link to sign in. There's no password. Signing in lets
      you see all your email updates in one place and report problems on pages.
    </p>
  </PageHeading>
  <form class="card" action="/sign-in/link" method="post">
    <input type="hidden" name="next" :value="next" />
    <FormField
      label="Email address"
      hint="Use the address you get email updates at, if you have any. We never show or share it."
      :error="messages[error]"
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
    <button type="submit" class="button">Email me a link</button>
  </form>
  <p class="text-muted">
    Site admins:
    <NuxtLink to="/admin/sign-in">sign in with a password</NuxtLink>.
  </p>
</template>
