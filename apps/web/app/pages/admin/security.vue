<script setup lang="ts">
const { data: admin, refresh } = await useFetch("/api/admin/me");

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
  } catch {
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
    code.value = "";
    await refresh();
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
    await refresh();
  }, "That password isn't right.");
}
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Sign-in security' }]"
  />
  <PageHeading title="Sign-in security">
    <p>
      A second factor asks for a code from an authenticator app after your
      password, so a leaked password alone can't reach the admin tools.
    </p>
  </PageHeading>
  <StatusNotice v-if="done" :title="done" />

  <template v-if="admin?.twoFactorEnabled && !setup">
    <p>A second factor is on for {{ admin.email }}.</p>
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
</template>

<style scoped>
.secret {
  overflow-wrap: anywhere;
}

.codes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
  max-width: 40rem;
  padding: 0;
  list-style: none;
}
</style>
