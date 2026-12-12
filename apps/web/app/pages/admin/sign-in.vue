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
  <main>
    <h1>Sign in</h1>
    <p>For the site's admin. There's no public sign-up.</p>
    <form @submit.prevent="signIn">
      <p>
        <label for="email">Email</label><br />
        <input
          id="email"
          v-model="email"
          type="email"
          autocomplete="username"
          required
        />
      </p>
      <p>
        <label for="password">Password</label><br />
        <input
          id="password"
          v-model="password"
          type="password"
          autocomplete="current-password"
          required
        />
      </p>
      <p v-if="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="pending">Sign in</button>
    </form>
  </main>
</template>
