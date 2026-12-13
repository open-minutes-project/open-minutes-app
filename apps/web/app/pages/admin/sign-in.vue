<script setup lang="ts">
const route = useRoute();
const email = ref("");
const password = ref("");
const error = ref("");
const pending = ref(false);

useHead({
  title: "Sign in",
  meta: [{ name: "robots", content: "noindex" }],
});

/** Signs in with Better Auth, then continues to the admin page asked for. */
async function signIn(): Promise<void> {
  pending.value = true;
  error.value = "";
  try {
    await $fetch("/api/auth/sign-in/email", {
      method: "POST",
      body: { email: email.value, password: password.value },
    });
    await navigateTo(afterSignInPath(route.query.next));
  } catch (caught) {
    const status = (caught as { statusCode?: number }).statusCode;
    error.value =
      status === 429
        ? "Too many attempts. Wait a minute and try again."
        : "That email and password don't match an admin account.";
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <PageHeading title="Sign in">
    <p>For the site's admin. There's no public sign-up.</p>
  </PageHeading>
  <form class="sign-in" @submit.prevent="signIn">
    <div class="sign-in__field">
      <label for="email">Email</label>
      <input
        id="email"
        v-model="email"
        type="email"
        autocomplete="username"
        required
      />
    </div>
    <div class="sign-in__field">
      <label for="password">Password</label>
      <input
        id="password"
        v-model="password"
        type="password"
        autocomplete="current-password"
        required
      />
    </div>
    <p v-if="error" role="alert" class="sign-in__error">{{ error }}</p>
    <button type="submit" class="button" :disabled="pending">Sign in</button>
  </form>
</template>

<style scoped>
.sign-in {
  max-width: 26rem;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-paper);
  box-shadow: var(--shadow-card);
}

.sign-in__field {
  margin-bottom: var(--space-3);
}

.sign-in__field label {
  display: block;
  margin-bottom: var(--space-1);
  font-weight: 700;
}

.sign-in__field input {
  width: 100%;
}

.sign-in__error {
  padding: var(--space-1) var(--space-2);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}
</style>
