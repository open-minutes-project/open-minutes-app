<script setup lang="ts">
interface DeviceVerification {
  userCode: string;
  status: "pending";
  client: string;
}

type DeviceDecision = "approved" | "denied";

interface DeviceErrorDetails {
  error?: string;
  status?: "pending" | DeviceDecision;
}

interface DeviceErrorEnvelope {
  statusCode?: number;
  statusMessage?: string;
  data?: DeviceErrorDetails | DeviceErrorEnvelope;
}

interface FailureDetails {
  statusCode: number | undefined;
  code: string;
  status: DeviceErrorDetails["status"];
  message: string;
}

const WORKER_CLIENT_NAME = "Open Minutes transcription worker";

const route = useRoute();
const requestFetch = useRequestFetch();
const routeCode = computed(() => {
  const value = route.query.user_code;
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first.trim() : "";
});
const hasCode = computed(() => Boolean(routeCode.value));
const action = ref<"approve" | "deny" | null>(null);
const actionError = ref("");
const decision = ref<DeviceDecision | null>(null);

useHead({
  title: "Approve a transcription worker",
  meta: [{ name: "robots", content: "noindex" }],
});

/**
 * Pulls the typed code and status out of a server or `$fetch` error.
 * @param caught The request failure.
 * @returns Its HTTP status, application code, device status and message.
 */
function failureDetails(caught: unknown): FailureDetails {
  const error = caught as DeviceErrorEnvelope | null | undefined;
  const payload = error?.data;
  const envelope =
    payload && "statusCode" in payload
      ? (payload as DeviceErrorEnvelope)
      : undefined;
  const details = (envelope ? envelope.data : payload) as
    | DeviceErrorDetails
    | undefined;
  return {
    statusCode: error?.statusCode ?? envelope?.statusCode,
    code: details?.error ?? "",
    status: details?.status,
    message: error?.statusMessage ?? envelope?.statusMessage ?? "",
  };
}

/**
 * Turns an API failure into a clear explanation for an admin.
 * @param caught The request failure.
 * @param fallback What to say when the failure has no useful detail.
 * @returns A sentence the page can show.
 */
function describeError(caught: unknown, fallback: string): string {
  const { statusCode, code, status, message } = failureDetails(caught);
  switch (code) {
    case "expired":
      return "That code has expired. Run the setup command again to get a new code.";
    case "unknown_client":
      return "This code is for an unknown client, so it can't be approved here.";
    case "already_processed":
      if (status === "denied") {
        return "This code has already been denied. Run setup again to start a new request.";
      }
      if (status === "approved") {
        return "This code has already been approved. Run setup again if you need a new request.";
      }
      return "This code has already been processed. Run setup again if you need a new request.";
    case "unknown_code":
    case "invalid_code":
      return "That code isn't valid. Check the code shown by the worker and try again.";
    case "forbidden":
    case "unauthorized":
      return "You need an admin account to approve a transcription worker.";
    default:
      return statusCode === 401
        ? "You need an admin account to approve a transcription worker."
        : message || fallback;
  }
}

const {
  data,
  error,
  pending: verifying,
} = await useAsyncData(
  () => `admin-device-${routeCode.value}`,
  async () => {
    if (!routeCode.value) return null;
    return await requestFetch<DeviceVerification>("/api/admin/device", {
      query: { user_code: routeCode.value },
    });
  },
  { watch: [routeCode], default: () => null },
);

const device = computed(() => data.value ?? null);
const loadError = computed(() =>
  error.value
    ? describeError(
        error.value,
        "We couldn't check that code. Check the code and try again.",
      )
    : "",
);
const clientName = computed(() => device.value?.client ?? WORKER_CLIENT_NAME);
const shownCode = computed(() => device.value?.userCode ?? routeCode.value);
const isPending = computed(() =>
  Boolean(device.value?.status === "pending" && !decision.value),
);
const settledStatus = computed(() => decision.value);
const settledTitle = computed(() => {
  if (settledStatus.value === "approved") return "Worker approved";
  if (settledStatus.value === "denied") return "Worker denied";
  return "This request was already processed";
});
const settledDetail = computed(() => {
  if (settledStatus.value === "approved") {
    return "The worker can now finish setup.";
  }
  if (settledStatus.value === "denied") {
    return "The worker wasn't enrolled and will receive an access_denied error.";
  }
  return "Run the setup command again to start a new request.";
});

/**
 * Approves or denies the displayed device request.
 * @param kind The admin's decision.
 * @returns Nothing.
 */
async function decide(kind: "approve" | "deny"): Promise<void> {
  if (!isPending.value) return;
  action.value = kind;
  actionError.value = "";
  try {
    await $fetch(`/api/admin/device/${kind}`, {
      method: "POST",
      body: { userCode: shownCode.value },
    });
    decision.value = kind === "approve" ? "approved" : "denied";
  } catch (caught) {
    const form = secondFactorForm(caught, route.fullPath);
    if (form) {
      await navigateTo(form);
      return;
    }
    actionError.value = describeError(
      caught,
      kind === "approve"
        ? "The request couldn't be approved. Try again."
        : "The request couldn't be denied. Try again.",
    );
  } finally {
    action.value = null;
  }
}
</script>

<template>
  <AppBreadcrumbs
    :items="[
      { label: 'Admin', to: '/admin' },
      { label: 'Transcription', to: '/admin/transcription' },
      { label: 'Device approval' },
    ]"
  />
  <PageHeading title="Approve a transcription worker">
    <p>
      Open Minutes transcription workers ask for access with a code. Check that
      the code matches the command on your computer before approving it.
    </p>
  </PageHeading>

  <p v-if="hasCode && verifying && !device && !loadError" role="status">
    Checking code…
  </p>

  <p v-if="loadError" role="alert" data-testid="device-error">
    {{ loadError }}
  </p>

  <StatusNotice
    v-if="hasCode && settledStatus"
    data-testid="device-status"
    :title="settledTitle"
  >
    <p>{{ settledDetail }}</p>
    <p>{{ clientName }} · <code>{{ shownCode }}</code></p>
  </StatusNotice>

  <section
    v-else-if="hasCode && isPending && device"
    class="card request"
    aria-labelledby="device-request-heading"
  >
    <h2 id="device-request-heading">Review this request</h2>
    <dl class="facts">
      <div>
        <dt>Client</dt>
        <dd>{{ clientName }}</dd>
      </div>
      <div>
        <dt>Code</dt>
        <dd><code data-testid="device-code">{{ shownCode }}</code></dd>
      </div>
    </dl>
    <div class="warning" role="note">
      <p class="warning__title">
        Approve only a code from a command you just ran on your own computer.
      </p>
      <p>
        If you didn't start setup yourself, choose Deny. Approving lets this
        worker join your transcription queue.
      </p>
    </div>
    <p v-if="actionError" role="alert">{{ actionError }}</p>
    <div class="actions">
      <button
        type="button"
        class="button"
        :disabled="action !== null"
        @click="decide('approve')"
      >
        {{ action === "approve" ? "Approving…" : "Approve" }}
      </button>
      <button
        type="button"
        class="button button--secondary"
        :disabled="action !== null"
        @click="decide('deny')"
      >
        {{ action === "deny" ? "Denying…" : "Deny" }}
      </button>
    </div>
  </section>

  <form
    v-if="!hasCode || Boolean(loadError)"
    class="card code-form"
    method="get"
    action="/admin/device"
  >
    <FormField
      label="Code shown by the worker"
      hint="Enter the code printed in your terminal by the setup command."
    >
      <template #default="field">
        <input
          :id="field.id"
          name="user_code"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          required
          :value="hasCode ? routeCode : ''"
          :aria-invalid="field.invalid"
          :aria-describedby="field.describedby"
        />
      </template>
    </FormField>
    <button type="submit" class="button">Check code</button>
  </form>
</template>

<style scoped>
.request,
.code-form {
  max-width: 44rem;
}

.request h2 {
  margin-top: 0;
}

.facts {
  margin-bottom: var(--space-3);
}

.facts > div {
  display: grid;
  grid-template-columns: minmax(6rem, 10rem) 1fr;
  gap: var(--space-2);
  padding-block: 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.facts dt {
  color: var(--color-ink-muted);
  font-weight: var(--weight-strong);
}

.facts dd {
  margin: 0;
}

.facts code {
  font-size: var(--text-lg);
  font-weight: var(--weight-strong);
  letter-spacing: 0.04em;
}

.warning {
  margin-bottom: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: var(--border-strong);
  border-left-width: 0.5rem;
  background: var(--color-highlight);
  color: var(--color-on-highlight);
}

.warning p {
  margin: 0;
}

.warning .warning__title {
  margin-bottom: var(--space-1);
  font-weight: var(--weight-strong);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

[role="alert"] {
  margin-bottom: var(--space-3);
  padding: var(--space-2);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
  font-weight: var(--weight-strong);
}

@media (max-width: 32rem) {
  .facts > div {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
