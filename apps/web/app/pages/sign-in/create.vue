<script setup lang="ts">
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";

const route = useRoute();
const next = computed(() => safeNext(route.query.next));
const { data: options } = await useFetch("/api/sign-in-options");
const siteKey = computed(() => options.value?.siteKey ?? null);
const { viewer } = useViewer();

useHead({
  title: "Create an account",
  meta: [{ name: "robots", content: "noindex" }],
});

const check = useTemplateRef<{ reset: () => void }>("check");
const botCheck = ref("");
/** Kept for another try after a closed prompt, since it works once. */
let ticket = "";
const pending = ref(false);
const error = ref("");
/** The new account's code, once there's an account. */
const code = ref("");
const hasPasskey = ref(false);
const failure = ref("");

/**
 * Gets a ticket to create one account, unless there's one left to use.
 * @returns The ticket.
 */
async function getTicket(): Promise<string> {
  if (!ticket) {
    const issued = await $fetch("/api/sign-up-ticket", {
      method: "POST",
      body: { turnstile: botCheck.value },
    });
    ({ ticket } = issued);
  }
  return ticket;
}

/**
 * Says why no account was created.
 * @param caught What went wrong.
 * @returns The message.
 */
function explain(caught: unknown): string {
  const status = failedStatus(caught);
  // A closed prompt fails before the site hears of it, so the ticket is good.
  if (status === undefined) {
    return "No account was created, because the passkey prompt didn't finish. Try again.";
  }
  ticket = "";
  check.value?.reset();
  if (status === 429) {
    return "Too many accounts were created from your network. Wait an hour and try again.";
  }
  if (status === 422) return "Finish the check that you're not a bot first.";
  return "No account was created. Try again.";
}

/**
 * Creates the account, then shows its code.
 * @param create Creates it and returns the code.
 * @returns Nothing.
 */
async function attempt(create: () => Promise<string>): Promise<void> {
  pending.value = true;
  error.value = "";
  try {
    code.value = await create();
  } catch (caught) {
    error.value = explain(caught);
  } finally {
    pending.value = false;
  }
}

/** Creates an account with a passkey, then makes its code. */
async function withPasskey(): Promise<void> {
  if (!browserSupportsWebAuthn()) {
    error.value =
      "This browser can't use passkeys. Create an account with a recovery code.";
    return;
  }
  await attempt(async () => {
    await registerPasskey({ ticket: await getTicket() });
    hasPasskey.value = true;
    try {
      const made = await $fetch<{ code: string }>(
        "/api/auth/recovery-code/create",
        { method: "POST", body: {} },
      );
      return made.code;
    } catch {
      // The account exists; its page offers to make a code.
      openAs("/account");
      return "";
    }
  });
}

/** Creates an account that has only a code. */
async function withCode(): Promise<void> {
  await attempt(async () => {
    const made = await $fetch<{ code: string }>(
      "/api/auth/sign-up/recovery-code",
      { method: "POST", body: { ticket: await getTicket() } },
    );
    return made.code;
  });
}

/** Records that the code is saved. Without a passkey, using it signs in. */
async function finish(): Promise<void> {
  pending.value = true;
  failure.value = "";
  try {
    await $fetch(
      hasPasskey.value
        ? "/api/auth/recovery-code/confirm"
        : "/api/auth/sign-in/recovery-code",
      { method: "POST", body: { code: code.value } },
    );
    openAs(next.value);
  } catch {
    failure.value = "That didn't work. Wait a minute and try again.";
    pending.value = false;
  }
}
</script>

<template>
  <template v-if="code">
    <PageHeading
      :title="hasPasskey ? 'Your account is ready' : 'One more step'"
    />
    <RecoveryCodeSaver
      :code="code"
      :skippable="hasPasskey"
      :pending="pending"
      :failure="failure"
      @confirmed="finish"
      @skipped="openAs(next)"
    />
  </template>
  <template v-else-if="viewer.role !== 'public'">
    <PageHeading title="You're already signed in" />
    <p><NuxtLink to="/account">Go to your account</NuxtLink></p>
  </template>
  <template v-else-if="!options?.signUpsOpen">
    <PageHeading title="New accounts aren't open yet" />
    <p>
      <NuxtLink :to="{ path: '/sign-in', query: { next } }"
        >Go to the sign-in page</NuxtLink
      >
    </p>
  </template>
  <template v-else>
    <PageHeading title="Create an account">
      <p>
        We don't ask for your name or an email address. Your account gets a
        random name, which only you and the site's admins see.
      </p>
    </PageHeading>
    <div class="card card--form">
      <p>
        <strong>We can't restore a lost account.</strong> If you lose every
        passkey and your recovery code, the account is gone, because we have no
        other way to know it's yours.
      </p>
      <p v-if="error" role="alert">{{ error }}</p>
      <TurnstileCheck
        v-if="siteKey"
        ref="check"
        v-model="botCheck"
        :site-key="siteKey"
      />
      <h2>With a passkey</h2>
      <p>
        You sign in with your fingerprint, face or screen lock. It's the safest
        choice, and you'll get a recovery code as a backup.
      </p>
      <button
        type="button"
        class="button"
        :disabled="pending"
        @click="withPasskey"
      >
        Create an account with a passkey
      </button>
      <h2>With only a recovery code</h2>
      <p>
        For a shared or older device. You sign in by typing a 25-character code,
        so keep it private: anyone who has it can sign in as you.
      </p>
      <button
        type="button"
        class="button button--secondary"
        :disabled="pending"
        @click="withCode"
      >
        Create an account with a code
      </button>
      <noscript>
        <p>Creating an account needs JavaScript.</p>
      </noscript>
    </div>
    <p>
      Already have an account?
      <NuxtLink :to="{ path: '/sign-in', query: { next } }">Sign in</NuxtLink>
    </p>
  </template>
</template>

<style scoped>
.card h2 {
  margin-top: var(--space-4);
  font-size: var(--text-md, 1.125rem);
}
</style>
