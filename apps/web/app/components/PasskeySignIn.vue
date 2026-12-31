<script setup lang="ts">
/** The button that signs in with a passkey, and the way to use a code. */
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";

const props = defineProps<{
  /** Where to go after signing in, already checked with `safeNext`. */
  next: string;
}>();

const pending = ref(false);
const error = ref("");

/** Signs in, then opens the page asked for. */
async function signIn(): Promise<void> {
  error.value = "";
  if (!browserSupportsWebAuthn()) {
    error.value = "This browser can't use passkeys. Use a recovery code.";
    return;
  }
  pending.value = true;
  try {
    await signInWithPasskey();
    openAs(props.next);
  } catch (caught) {
    error.value =
      failedStatus(caught) === 429
        ? "Too many attempts. Wait a minute and try again."
        : "Passkey sign-in didn't finish. Try again, or use your recovery code.";
    pending.value = false;
  }
}
</script>

<template>
  <div class="passkey-sign-in">
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="passkey-sign-in__ways">
      <slot />
      <button
        type="button"
        class="button button--secondary"
        :disabled="pending"
        @click="signIn"
      >
        Sign in with a passkey
      </button>
      <NuxtLink :to="{ path: '/sign-in/recovery', query: { next } }"
        >Use a recovery code</NuxtLink
      >
    </div>
    <noscript>
      <p>Passkeys and recovery codes need JavaScript.</p>
    </noscript>
  </div>
</template>

<style scoped>
.passkey-sign-in {
  margin-bottom: var(--space-4);
}

.passkey-sign-in__ways {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}
</style>
