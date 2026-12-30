<script setup lang="ts">
/** The signed-in person's passkeys, to add to and remove from. */
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";

const props = defineProps<{
  /** Where to prove who you are again, when it's been too long. */
  verifyPath: string;
}>();
const emit = defineEmits<{ changed: [] }>();

/** Ask for a fresh sign-in when the verification window has passed.
 * @param caught The failed request.
 * @param fallback What to show for other failures.
 * @returns Nothing.
 */
async function handleFailure(caught: unknown, fallback: string): Promise<void> {
  const status = failedStatus(caught);
  if (status === 403 || status === 401) {
    await navigateTo(props.verifyPath);
    return;
  }
  error.value =
    status === 409
      ? "Save a recovery code first. Without one, this passkey is your only way in."
      : fallback;
}

interface Passkey {
  id: string;
  name: string | null;
}
const {
  data: keys,
  error: loadError,
  refresh,
} = await useFetch<Passkey[]>("/api/auth/passkey/list-user-passkeys", {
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

/** Register a discoverable credential for the signed-in account. */
async function add(): Promise<void> {
  pending.value = true;
  message.value = "";
  error.value = "";
  try {
    await registerPasskey({ name: name.value });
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
  <slot />
  <StatusNotice v-if="message" :title="message" />
  <p v-if="error" role="alert">{{ error }}</p>
  <p v-if="loadError" role="alert">
    Couldn't load your passkeys. Reload to try again.
  </p>
  <p v-else-if="keys && !keys.length">You have no passkeys yet.</p>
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
        Remove<span class="visually-hidden">
          {{ key.name || "unnamed passkey" }}</span
        >
      </button>
    </li>
  </ul>
  <form v-if="supported" class="card card--form" @submit.prevent="add">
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
