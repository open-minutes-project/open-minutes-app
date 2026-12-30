<script setup lang="ts">
import {
  browserSupportsWebAuthn,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
} from "@simplewebauthn/browser";

const emit = defineEmits<{ changed: [] }>();

/** Ask for a fresh code when the verification window has passed.
 * @param caught The failed request.
 * @param fallback What to show for other failures.
 * @returns Nothing.
 */
async function handleFailure(caught: unknown, fallback: string): Promise<void> {
  if ((caught as { statusCode?: number }).statusCode === 403) {
    await navigateTo({ path: VERIFY_PATH, query: { next: SECURITY_PATH } });
    return;
  }
  error.value = fallback;
}

interface AdminKey {
  id: string;
  name: string | null;
}
const {
  data: keys,
  error: loadError,
  refresh,
} = await useFetch<AdminKey[]>("/api/auth/passkey/list-user-passkeys", {
  server: false,
});
const supported = ref(false);
onMounted(() => {
  supported.value = browserSupportsWebAuthn();
});
const name = ref("");
const pending = ref(false);
const message = ref("");
const error = ref("");
const removing = ref("");

/** Register a discoverable credential using the current admin session. */
async function add(): Promise<void> {
  pending.value = true;
  message.value = "";
  error.value = "";
  try {
    const optionsJSON = await $fetch<PublicKeyCredentialCreationOptionsJSON>(
      "/api/auth/passkey/generate-register-options",
      { retry: 0 },
    );
    const response = await startRegistration({ optionsJSON });
    await $fetch("/api/auth/passkey/verify-registration", {
      method: "POST",
      body: { response, name: name.value },
    });
    name.value = "";
    message.value = "Passkey added.";
    await refresh();
    emit("changed");
  } catch (caught) {
    await handleFailure(
      caught,
      "Couldn't add the passkey. Try again or sign out and sign back in first.",
    );
  } finally {
    pending.value = false;
  }
}

/** Remove the confirmed credential from this account. */
async function remove(): Promise<void> {
  pending.value = true;
  message.value = "";
  error.value = "";
  try {
    await $fetch("/api/auth/passkey/delete-passkey", {
      method: "POST",
      body: { id: removing.value },
    });
    removing.value = "";
    message.value = "Passkey removed.";
    await refresh();
    emit("changed");
  } catch (caught) {
    await handleFailure(caught, "Couldn't remove the passkey. Try again.");
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <h2>Passkeys</h2>
  <p>
    Use your device’s screen lock or security key instead of your password and
    authenticator code. Keep your password as a backup.
  </p>
  <StatusNotice v-if="message" :title="message" />
  <p v-if="error" role="alert">{{ error }}</p>
  <p v-if="loadError" role="alert">
    Couldn't load your passkeys. Reload to try again.
  </p>
  <ul v-if="keys?.length" class="passkeys" role="list">
    <li v-for="key in keys" :key="key.id">
      <span class="passkeys__name">{{ key.name || "Unnamed passkey" }}</span>
      <span v-if="removing === key.id" class="passkeys__confirm">
        <button
          class="button"
          type="button"
          :disabled="pending"
          @click="remove"
        >
          Confirm removal
        </button>
        <button
          class="button button--secondary"
          type="button"
          :disabled="pending"
          @click="removing = ''"
        >
          Cancel
        </button>
      </span>
      <button
        v-else
        class="button button--secondary"
        type="button"
        :disabled="pending"
        @click="removing = key.id"
      >
        Remove
      </button>
    </li>
  </ul>
  <form v-if="supported" class="card" @submit.prevent="add">
    <FormField
      label="Passkey name"
      hint="Choose a name you’ll recognize, like Work laptop."
    >
      <template #default="f">
        <input
          :id="f.id"
          v-model.trim="name"
          required
          maxlength="80"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <button type="submit" class="button" :disabled="pending || !name">
      Add passkey
    </button>
  </form>
  <p v-else>
    To add a passkey, use a supported browser over HTTPS or localhost.
  </p>
</template>

<style scoped>
.passkeys {
  max-width: 40rem;
  margin-bottom: var(--space-3);
  padding: 0;
  list-style: none;
}

.passkeys li {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  align-items: center;
  padding-block: 0.75rem;
  border-top: 1px solid var(--color-border);
}

.passkeys__confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.passkeys__name {
  flex: 1 1 12rem;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
