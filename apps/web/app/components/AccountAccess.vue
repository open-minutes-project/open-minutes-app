<script setup lang="ts">
/** How the signed-in person gets into their account, and changes to it. */
const props = defineProps<{
  /** Their email address, if the account has one. */
  email: string | null;
  recoveryCode: { createdAt: string; confirmedAt: string | null } | null;
  canRemoveEmail: boolean;
}>();
const emit = defineEmits<{ changed: [] }>();

const locale = useLocale();
/** Where to sign in again when the last time was too long ago. */
const signInAgain = "/sign-in?again=1&next=/account";

const code = ref("");
const pending = ref(false);
const message = ref("");
const error = ref("");
/** The step being confirmed, since neither can be undone. */
const confirming = ref<"code" | "email" | null>(null);

/**
 * Runs one change, asking for a new sign-in when it takes one.
 * @param work The change.
 * @returns Nothing.
 */
async function attempt(work: () => Promise<void>): Promise<void> {
  pending.value = true;
  message.value = "";
  error.value = "";
  try {
    await work();
    confirming.value = null;
  } catch (caught) {
    const status = failedStatus(caught);
    if (status === 401 || status === 403) await navigateTo(signInAgain);
    else error.value = "That didn't work. Try again.";
  } finally {
    pending.value = false;
  }
}

/**
 * Posts to one of the account endpoints.
 * @param path The endpoint, under `/api/auth`.
 * @param body What to send.
 * @returns The answer.
 */
async function post<T>(path: string, body: object = {}): Promise<T> {
  return (await $fetch(`/api/auth${path}`, { method: "POST", body })) as T;
}

const makeCode = () =>
  attempt(async () => {
    ({ code: code.value } = await post<{ code: string }>(
      "/recovery-code/create",
    ));
    emit("changed");
  });

const confirmCode = () =>
  attempt(async () => {
    await post("/recovery-code/confirm", { code: code.value });
    code.value = "";
    message.value = "Recovery code saved.";
    emit("changed");
  });

const removeEmail = () =>
  attempt(async () => {
    await post("/account/remove-email");
    message.value = "Your email address is removed.";
    emit("changed");
  });

const signOutEverywhere = () =>
  attempt(async () => {
    await post("/account/sign-out-everywhere");
    openAs("/");
  });

const saved = computed(() => props.recoveryCode?.confirmedAt ?? null);
</script>

<template>
  <section class="access">
    <StatusNotice v-if="message" :title="message" />
    <p v-if="error" role="alert">{{ error }}</p>

    <PasskeyList :verify-path="signInAgain">
      <p>
        A passkey signs you in with your fingerprint, face or screen lock. Add
        one on each device you use.
      </p>
    </PasskeyList>

    <RecoveryCodeSaver
      v-if="code"
      :code="code"
      :pending="pending"
      :failure="error"
      @confirmed="confirmCode"
    />
    <template v-else>
      <h2 id="recovery-code">Recovery code</h2>
      <p v-if="saved">
        You saved a recovery code on
        {{ formatDate(saved.slice(0, 10), locale) }}. It signs you in without a
        passkey.
      </p>
      <p v-else>
        <strong>You have no saved recovery code.</strong>
        <template v-if="email">
          It signs you in without a passkey or an email.
        </template>
        <template v-else>
          If you lose your passkeys, you lose this account, and we can't restore
          it.
        </template>
      </p>
      <template v-if="confirming === 'code'">
        <p>
          The old code stops working at once, and your other devices are signed
          out.
        </p>
        <div class="access__actions">
          <button
            type="button"
            class="button"
            :disabled="pending"
            @click="makeCode"
          >
            Replace my code
          </button>
          <button
            type="button"
            class="button button--secondary"
            @click="confirming = null"
          >
            Cancel
          </button>
        </div>
      </template>
      <button
        v-else
        type="button"
        class="button button--secondary"
        :disabled="pending"
        @click="saved ? (confirming = 'code') : makeCode()"
      >
        Make a new recovery code
      </button>
    </template>

    <template v-if="email && canRemoveEmail">
      <h2 id="email-address">Email address</h2>
      <p v-if="!saved">
        You can remove {{ email }} from your account once you've saved a
        recovery code.
      </p>
      <template v-else-if="confirming === 'email'">
        <p>
          Sign-in links will stop working, and any email updates sent to
          {{ email }} will stop. We can't restore the account if you lose your
          passkeys and recovery code. Your account gets a random name.
        </p>
        <div class="access__actions">
          <button
            type="button"
            class="button"
            :disabled="pending"
            @click="removeEmail"
          >
            Remove it
          </button>
          <button
            type="button"
            class="button button--secondary"
            @click="confirming = null"
          >
            Cancel
          </button>
        </div>
      </template>
      <template v-else>
        <p>You can use this account without {{ email }}.</p>
        <button
          type="button"
          class="button button--secondary"
          @click="confirming = 'email'"
        >
          Remove my email address
        </button>
      </template>
    </template>

    <h2>Sign out</h2>
    <div class="access__actions">
      <form action="/sign-out" method="post">
        <button type="submit" class="button button--secondary">Sign out</button>
      </form>
      <button
        type="button"
        class="button button--secondary"
        :disabled="pending"
        @click="signOutEverywhere"
      >
        Sign out everywhere
      </button>
    </div>
    <noscript>
      <p>Changing how you sign in needs JavaScript.</p>
    </noscript>
  </section>
</template>

<style scoped>
.access {
  margin-bottom: var(--space-4);
}

.access__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.access__actions form {
  margin: 0;
}
</style>
