<script setup lang="ts">
/**
 * Asks a signed-in admin for a code (ADR 0024): when their session has only
 * shown a password, or before something that takes a recent code.
 */
const route = useRoute();
const code = ref("");
const error = ref("");
const pending = ref(false);
const useBackup = ref(false);

useHead({
  title: "Enter a code",
  meta: [{ name: "robots", content: "noindex" }],
});

/** Checks the code, then goes back to the page that asked for it. */
async function verify(): Promise<void> {
  pending.value = true;
  error.value = "";
  try {
    await $fetch(
      useBackup.value
        ? "/api/auth/two-factor/verify-backup-code"
        : "/api/auth/two-factor/verify-totp",
      { method: "POST", body: { code: code.value.replaceAll(/\s/gu, "") } },
    );
    await navigateTo(afterSignInPath(route.query.next));
  } catch (caught) {
    const status = (caught as { statusCode?: number }).statusCode;
    error.value =
      status === 429
        ? "Too many attempts. Wait a few minutes and try again."
        : "That code didn't work. Check it and try again.";
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <PageHeading title="Enter a code">
    <p>This part of the site needs a code from your second factor.</p>
  </PageHeading>
  <form class="card" @submit.prevent="verify">
    <FormField
      :label="useBackup ? 'Backup code' : 'Code from your authenticator app'"
      :error="error || undefined"
    >
      <template #default="f">
        <input
          :id="f.id"
          v-model="code"
          :inputmode="useBackup ? 'text' : 'numeric'"
          autocomplete="one-time-code"
          required
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <div class="actions">
      <button type="submit" class="button" :disabled="pending">Continue</button>
      <button
        type="button"
        class="button button--secondary"
        @click="useBackup = !useBackup"
      >
        {{ useBackup ? "Use the app's code" : "Use a backup code" }}
      </button>
    </div>
  </form>
  <p>
    Lost both your app and your backup codes? The site's owner can reset them
    from the command line. You can also sign out from the admin menu.
  </p>
</template>

<style scoped>
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
