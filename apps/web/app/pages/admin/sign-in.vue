<script setup lang="ts">
import {
  browserSupportsWebAuthn,
  startAuthentication,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";

const supportsPasskeys = ref(false);
onMounted(() => {
  supportsPasskeys.value = browserSupportsWebAuthn();
});

const route = useRoute();
const email = ref("");
const password = ref("");
const code = ref("");
const error = ref("");
const pending = ref(false);
/** Set once the password is right and a second factor is needed. */
const needsCode = ref(false);
const useBackup = ref(false);

useHead({
  title: "Sign in",
  meta: [{ name: "robots", content: "noindex" }],
});

/** A verified passkey replaces both password and authenticator code. */
async function usePasskey(): Promise<void> {
  pending.value = true;
  error.value = "";
  try {
    const optionsJSON = await $fetch<PublicKeyCredentialRequestOptionsJSON>(
      "/api/auth/passkey/generate-authenticate-options",
      { retry: 0 },
    );
    const response = await startAuthentication({ optionsJSON });
    await $fetch("/api/auth/passkey/verify-authentication", {
      method: "POST",
      body: { response },
    });
    await navigateTo(afterSignInPath(route.query.next));
  } catch (caught) {
    error.value =
      (caught as { statusCode?: number }).statusCode === 429
        ? "Too many attempts. Wait a minute and try again."
        : "Passkey sign-in didn't finish. Try again or use your password.";
  } finally {
    pending.value = false;
  }
}

/** Checks the second factor, then continues to the admin page asked for. */
async function verifyCode(): Promise<void> {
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
        ? "Too many attempts. Wait a minute and try again."
        : "That code didn't work. Check it and try again.";
  } finally {
    pending.value = false;
  }
}

/** Signs in with Better Auth, then continues to the admin page asked for. */
async function signIn(): Promise<void> {
  pending.value = true;
  error.value = "";
  try {
    const result = await $fetch<{ twoFactorRedirect?: boolean }>(
      "/api/auth/sign-in/email",
      {
        method: "POST",
        body: { email: email.value, password: password.value },
      },
    );
    if (result.twoFactorRedirect) {
      needsCode.value = true;
      return;
    }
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
  <form v-if="needsCode" class="sign-in" @submit.prevent="verifyCode">
    <div class="sign-in__field">
      <label for="code">{{
        useBackup ? "Backup code" : "Code from your authenticator app"
      }}</label>
      <input
        id="code"
        v-model="code"
        :inputmode="useBackup ? 'text' : 'numeric'"
        autocomplete="one-time-code"
        required
      />
    </div>
    <p v-if="error" role="alert" class="sign-in__error">{{ error }}</p>
    <div class="sign-in__actions">
      <button type="submit" class="button" :disabled="pending">Continue</button>
      <button type="button" class="link-button" @click="useBackup = !useBackup">
        {{ useBackup ? "Use the app's code" : "Use a backup code instead" }}
      </button>
    </div>
  </form>
  <form v-else class="sign-in" @submit.prevent="signIn">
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
    <div class="sign-in__actions">
      <button type="submit" class="button" :disabled="pending">Sign in</button>
      <button
        v-if="supportsPasskeys"
        type="button"
        class="button button--secondary"
        :disabled="pending"
        @click="usePasskey"
      >
        Use a passkey
      </button>
    </div>
  </form>
</template>

<style scoped>
.link-button {
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-link);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.sign-in {
  max-width: 26rem;
  padding: var(--space-3);
  border: var(--border-strong);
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
  font-weight: var(--weight-strong);
}

.sign-in__field input {
  width: 100%;
}

.sign-in__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.sign-in__error {
  padding: var(--space-1) var(--space-2);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}
</style>
