<script setup lang="ts">
const route = useRoute();
const adminTime = useAdminTime();
const { data: admin, refresh } = await useFetch("/api/admin/me");
/** Only answers once a second factor has been shown, if one is needed. */
const { data: security, refresh: refreshSecurity } = await useFetch(
  "/api/admin/security",
);

useHead({
  title: "Sign-in security",
  meta: [{ name: "robots", content: "noindex" }],
});

const password = ref("");
const code = ref("");
const error = ref("");
const done = ref("");
const pending = ref(false);
/** Set after the password is checked, until the first code is. */
const setup = ref<{ uri: string; secret: string; backupCodes: string[] }>();

/**
 * Runs one request, showing what went wrong if it fails.
 * @param work The request.
 * @param failure What to say if it fails.
 * @returns Nothing.
 */
async function attempt(
  work: () => Promise<void>,
  failure: string,
): Promise<void> {
  pending.value = true;
  error.value = "";
  try {
    await work();
  } catch (caught) {
    // Changing an existing second factor takes a recent code.
    if ((caught as { statusCode?: number }).statusCode === 403) {
      await navigateTo({ path: VERIFY_PATH, query: { next: SECURITY_PATH } });
      return;
    }
    error.value = failure;
  } finally {
    pending.value = false;
  }
}

/** Checks the password and starts setting up the authenticator app. */
async function start(): Promise<void> {
  await attempt(async () => {
    const result = await $fetch<{ totpURI: string; backupCodes: string[] }>(
      "/api/auth/two-factor/enable",
      { method: "POST", body: { password: password.value } },
    );
    setup.value = {
      uri: result.totpURI,
      secret: new URL(result.totpURI).searchParams.get("secret") ?? "",
      backupCodes: result.backupCodes,
    };
    password.value = "";
  }, "That password isn't right.");
}

/** Checks the first code from the app, which turns the second factor on. */
async function confirm(): Promise<void> {
  await attempt(async () => {
    await $fetch("/api/auth/two-factor/verify-totp", {
      method: "POST",
      body: { code: code.value.replaceAll(/\s/gu, "") },
    });
    done.value = "Second factor is on.";
    setup.value = undefined;
    code.value = "";
    await Promise.all([refresh(), refreshSecurity()]);
  }, "That code didn't work. Check the app's clock and try again.");
}

/** Turns the second factor off, after checking the password. */
async function disable(): Promise<void> {
  await attempt(async () => {
    await $fetch("/api/auth/two-factor/disable", {
      method: "POST",
      body: { password: password.value },
    });
    setup.value = undefined;
    password.value = "";
    done.value = "Second factor is off.";
    await Promise.all([refresh(), refreshSecurity()]);
  }, "That password isn't right.");
}

const confirmingReset = ref(false);

/** Ends every session and app connection, this one included. */
async function resetAccess(): Promise<void> {
  await attempt(async () => {
    await $fetch("/api/admin/security/reset", { method: "POST" });
    globalThis.location.assign(SIGN_IN_PATH);
  }, "That didn't work. Try again.");
}

const eventLabels: Record<string, string> = {
  "security.passkey_add": "Add passkey",
  "security.passkey_remove": "Remove passkey",
  "security.enroll": "Second factor set up",
  "security.disable": "Second factor turned off",
  "security.recover": "Backup code used",
  "security.backup_codes": "New backup codes made",
  "security.reset": "Access reset",
  "mcp.connect": "App connected",
  "device.approve": "Transcription worker approved",
};
const outcomeLabels: Record<string, string> = {
  succeeded: "Done",
  failed: "Failed",
  refused: "Turned away",
};
const eventColumns = [
  { key: "label", label: "Event" },
  { key: "outcome", label: "Outcome" },
  { key: "at", label: "When" },
];
const eventRows = computed(() =>
  (security.value?.events ?? []).map((e) => ({
    id: e.id,
    label: eventLabels[e.action] ?? e.action,
    outcome: outcomeLabels[e.outcome] ?? e.outcome,
    at: adminTime(e.at),
  })),
);
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Sign-in security' }]"
  />
  <PageHeading title="Sign-in security">
    <p>
      A second factor asks for a code from an authenticator app after your
      password. Once it’s on, you can also set up a passkey.
    </p>
  </PageHeading>
  <StatusNotice v-if="done" :title="done">
    <p v-if="route.query.next && !admin?.need">
      <NuxtLink :to="afterSignInPath(route.query.next)">Continue</NuxtLink>
    </p>
  </StatusNotice>
  <StatusNotice
    v-else-if="admin?.need === 'enroll' && !setup"
    title="Set up a second factor to use the admin tools"
  />

  <template v-if="admin?.twoFactorEnabled && !setup">
    <PasskeyList
      v-if="security"
      :verify-path="`${VERIFY_PATH}?next=${encodeURIComponent(SECURITY_PATH)}`"
      @changed="refreshSecurity()"
    >
      <p>
        Use your device’s screen lock or security key instead of your password
        and authenticator code. Keep your password as a backup.
      </p>
    </PasskeyList>
    <h2>Authenticator app</h2>
    <p>
      A second factor is on for {{ admin.email }}. Turning it off also removes
      all your passkeys.
    </p>
    <form class="card" @submit.prevent="disable">
      <FormField label="Password" :error="error || undefined">
        <template #default="f">
          <input
            :id="f.id"
            v-model="password"
            type="password"
            autocomplete="current-password"
            required
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <button
        type="submit"
        class="button button--secondary"
        :disabled="pending"
      >
        Turn off the second factor
      </button>
    </form>
  </template>

  <template v-else-if="setup">
    <h2>1. Add this account to your authenticator app</h2>
    <QrCode :value="setup.uri" label="QR code for your authenticator app" />
    <p>
      Or enter this key by hand: <code class="secret">{{ setup.secret }}</code>
    </p>
    <h2>2. Keep these backup codes somewhere safe</h2>
    <p>Each works once, if you lose the app.</p>
    <ul class="codes">
      <li v-for="backup in setup.backupCodes" :key="backup">
        <code>{{ backup }}</code>
      </li>
    </ul>
    <h2>3. Enter the code the app shows</h2>
    <form class="card" @submit.prevent="confirm">
      <FormField label="Code" :error="error || undefined">
        <template #default="f">
          <input
            :id="f.id"
            v-model="code"
            inputmode="numeric"
            autocomplete="one-time-code"
            required
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <button type="submit" class="button" :disabled="pending">
        Turn on the second factor
      </button>
    </form>
  </template>

  <form v-else class="card" @submit.prevent="start">
    <FormField
      label="Password"
      hint="To set up a second factor, confirm your password."
      :error="error || undefined"
    >
      <template #default="f">
        <input
          :id="f.id"
          v-model="password"
          type="password"
          autocomplete="current-password"
          required
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <button type="submit" class="button" :disabled="pending">Set up</button>
  </form>

  <template v-if="security">
    <h2>If someone else may have your password</h2>
    <p>
      This signs you out everywhere, disconnects your apps and cancels the
      changes they were waiting to make. Then set a new password from the
      command line.
    </p>
    <p v-if="security.workers.length">
      Transcription workers have their own access, so it doesn't stop them:
      {{ security.workers.map((w) => w.name).join(", ") }}.
      <NuxtLink to="/admin/transcription">Revoke any you don't trust</NuxtLink>.
    </p>
    <div class="actions">
      <template v-if="confirmingReset">
        <button
          type="button"
          class="button"
          :disabled="pending"
          @click="resetAccess"
        >
          Yes, sign out everywhere
        </button>
        <button
          type="button"
          class="button button--secondary"
          @click="confirmingReset = false"
        >
          Cancel
        </button>
      </template>
      <button
        v-else
        type="button"
        class="button button--secondary"
        @click="confirmingReset = true"
      >
        Sign out everywhere and disconnect apps
      </button>
    </div>

    <h2>Recent security events</h2>
    <DataTable
      v-if="eventRows.length"
      caption="Recent security events, newest first"
      :columns="eventColumns"
      :rows="eventRows"
      row-key="id"
      row-header="label"
    />
    <p v-else>Nothing yet.</p>
  </template>
</template>

<style scoped>
.secret {
  overflow-wrap: anywhere;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.codes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
  max-width: 40rem;
  padding: 0;
  list-style: none;
}
</style>
