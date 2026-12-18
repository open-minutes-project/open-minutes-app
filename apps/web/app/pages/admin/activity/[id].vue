<script setup lang="ts">
import {
  adminJobBudgetPause,
  adminJobKindLabel,
  adminJobTargetLabel,
  adminJobTriggerLabel,
  formatAdminJobSummary,
} from "~/utils/admin-work";

const route = useRoute();
const id = computed(() => String(route.params.id));

const { data: detail, refresh } = await useFetch(
  () => `/api/admin/activity/${id.value}`,
  { key: () => `admin-activity-${id.value}` },
);
if (!detail.value) {
  throw createError({ statusCode: 404, statusMessage: "No such run" });
}

const adminTime = useAdminTime();
const run = computed(() => detail.value!.run);
const title = computed(
  () =>
    `${adminJobKindLabel(run.value.kind)} of ${adminJobTargetLabel(run.value)}`,
);

useHead({
  title: () => title.value,
  meta: [{ name: "robots", content: "noindex" }],
});

// Only a run that can still change is worth refreshing.
const active = computed(
  () => run.value.status === "queued" || run.value.status === "running",
);
useVisiblePolling(async () => {
  if (active.value) await refresh();
});

const facts = computed(() => [
  { label: "Kind", value: adminJobKindLabel(run.value.kind) },
  {
    label: "Target",
    value: adminJobTargetLabel(run.value),
    to: run.value.targetPath ?? undefined,
  },
  { label: "Started by", value: adminJobTriggerLabel(run.value) },
  { label: "Queued", value: adminTime(run.value.queuedAt) },
  {
    label: "Started",
    value: run.value.startedAt ? adminTime(run.value.startedAt) : "Not yet",
  },
  {
    label: "Finished",
    value: run.value.finishedAt ? adminTime(run.value.finishedAt) : "Not yet",
  },
  {
    label: "Result",
    value: formatAdminJobSummary(run.value.kind, run.value.summary),
  },
  {
    label: "Paused by budget",
    value: adminJobBudgetPause(run.value.summary),
  },
]);

const importFacts = computed(() => {
  const importRun = detail.value?.importRun;
  if (!importRun) return [];
  return [
    {
      label: "Dates",
      value:
        importRun.rangeFrom || importRun.rangeTo
          ? `${importRun.rangeFrom ?? "the start"} to ${importRun.rangeTo ?? "today"}`
          : null,
    },
    {
      label: "Plugin",
      value: `${importRun.pluginId} ${importRun.pluginVersion}`,
      to: `/admin/plugins/${importRun.pluginId}`,
    },
    { label: "Meetings listed", value: String(importRun.meetingsListed) },
    { label: "New", value: String(importRun.meetingsCreated) },
    { label: "Updated", value: String(importRun.meetingsUpdated) },
    { label: "Skipped", value: String(importRun.meetingsSkipped) },
    { label: "Failed", value: String(importRun.meetingsFailed) },
    { label: "New document versions", value: String(importRun.versionsAdded) },
  ];
});

const historyLabels: Record<string, string> = {
  "job_run.create": "Requested",
  "job_run.retry": "Retried",
  "job_run.cancel": "Cancelled",
};

const busy = ref<"retry" | "cancel" | null>(null);
const message = ref("");
const failure = ref("");
const newRunId = ref<string | null>(null);

/**
 * Reads a readable message from a failed request.
 * @param caught What $fetch threw.
 * @param fallback What to say when the server gave no reason.
 * @returns The message.
 */
function errorMessage(caught: unknown, fallback: string): string {
  const error = caught as {
    data?: { statusMessage?: string; data?: { error?: string } };
  };
  return error.data?.data?.error ?? error.data?.statusMessage ?? fallback;
}

/** Queues the same work again as a new run. */
async function retry(): Promise<void> {
  busy.value = "retry";
  message.value = "";
  failure.value = "";
  try {
    const result = await $fetch<{ retryRunId: string }>(
      `/api/admin/activity/${id.value}/retry`,
      { method: "POST" },
    );
    newRunId.value = result.retryRunId;
    message.value = "Retry queued. It will start within a minute or two.";
  } catch (caught) {
    failure.value = errorMessage(caught, "The retry couldn't be queued.");
  } finally {
    busy.value = null;
    await refresh().catch(() => {});
  }
}

/** Cancels the run before it starts. */
async function cancel(): Promise<void> {
  busy.value = "cancel";
  message.value = "";
  failure.value = "";
  try {
    await $fetch(`/api/admin/activity/${id.value}/cancel`, { method: "POST" });
    message.value = "Cancelled. This run won't start.";
  } catch (caught) {
    failure.value = errorMessage(caught, "The run couldn't be cancelled.");
  } finally {
    busy.value = null;
    await refresh().catch(() => {});
  }
}
</script>

<template>
  <template v-if="detail">
    <AppBreadcrumbs
      :items="[
        { label: 'Admin', to: '/admin' },
        { label: 'Activity', to: '/admin/activity' },
        { label: title },
      ]"
    />
    <PageHeading :title="title">
      <p class="run-status" data-testid="run-status-tag">
        <JobStatusTag :status="run.status" />
      </p>
    </PageHeading>

    <DetailList :items="facts" data-testid="run-facts" />

    <section
      v-if="run.error"
      aria-labelledby="run-error-heading"
      data-testid="run-error-detail"
    >
      <h2 id="run-error-heading">Error</h2>
      <pre class="run-error">{{ run.error }}</pre>
    </section>

    <section aria-labelledby="run-actions-heading" data-testid="run-actions">
      <h2 id="run-actions-heading">Actions</h2>
      <p
        v-if="detail.actions.retry === null || detail.actions.cancel === null"
        class="run-actions"
      >
        <button
          v-if="detail.actions.retry === null"
          type="button"
          class="button"
          :disabled="busy !== null"
          data-testid="retry-run"
          @click="retry"
        >
          Retry
        </button>
        <button
          v-if="detail.actions.cancel === null"
          type="button"
          class="button button--secondary"
          :disabled="busy !== null"
          data-testid="cancel-run"
          @click="cancel"
        >
          Cancel this run
        </button>
      </p>
      <ul class="run-reasons">
        <li v-if="detail.actions.retry" data-testid="retry-unavailable">
          Retry isn't available. {{ detail.actions.retry }}
        </li>
        <li
          v-if="
            detail.actions.cancel &&
            detail.actions.cancel !== detail.actions.retry
          "
          data-testid="cancel-unavailable"
        >
          Cancel isn't available. {{ detail.actions.cancel }}
        </li>
      </ul>
      <p v-if="detail.backfill">
        <NuxtLink
          :to="`/admin/sources/${detail.backfill.sourceId}#backfills-heading`"
          data-testid="backfill-link"
          >Open this source's backfills</NuxtLink
        >
      </p>
      <p role="status" data-testid="action-status">
        {{ message }}
        <NuxtLink v-if="newRunId" :to="`/admin/activity/${newRunId}`"
          >Open the new run</NuxtLink
        >
      </p>
      <p v-if="failure" role="alert" data-testid="action-error">
        {{ failure }}
      </p>
    </section>

    <section
      v-if="detail.importRun"
      aria-labelledby="run-import-heading"
      data-testid="run-import"
    >
      <h2 id="run-import-heading">Import</h2>
      <DetailList :items="importFacts" />
      <template v-if="detail.importRun.errors.length">
        <h3>Meetings that failed</h3>
        <ul data-testid="run-import-errors">
          <li
            v-for="(error, index) in detail.importRun.errors"
            :key="index"
            class="run-import-error"
          >
            <code v-if="error.ref">{{ error.ref }}</code
            >{{ error.ref ? ": " : "" }}{{ error.message }}
          </li>
        </ul>
      </template>
      <details v-if="detail.importRun.log.length" class="run-log">
        <summary>Log ({{ detail.importRun.log.length }} lines)</summary>
        <pre data-testid="run-import-log">{{
          detail.importRun.log.join("\n")
        }}</pre>
      </details>
    </section>

    <section aria-labelledby="run-history-heading" data-testid="run-history">
      <h2 id="run-history-heading">History</h2>
      <p v-if="!detail.history.length">
        No one has acted on this run. Scheduled work starts on its own.
      </p>
      <ol v-else class="run-history">
        <li v-for="(entry, index) in detail.history" :key="index">
          {{ historyLabels[entry.action] ?? entry.action }}
          <template v-if="entry.actorName || entry.actorEmail">
            by {{ entry.actorName || entry.actorEmail }}
          </template>
          on {{ adminTime(entry.at)
          }}<template v-if="entry.relatedRunId"
            >.
            <NuxtLink :to="`/admin/activity/${entry.relatedRunId}`">{{
              entry.action === "job_run.retry"
                ? "Open the retry"
                : "Open the run this retried"
            }}</NuxtLink></template
          >
        </li>
      </ol>
    </section>
  </template>
</template>

<style scoped>
.run-status {
  margin: 0;
}

.run-error,
.run-log pre {
  max-height: 24rem;
  margin: 0;
  padding: var(--space-2);
  overflow: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-paper-muted);
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.run-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.run-reasons {
  padding-left: 0;
  color: var(--color-ink-muted);
  list-style: none;
}

.run-import-error {
  overflow-wrap: anywhere;
}

.run-log {
  margin-top: var(--space-3);
}

.run-log summary {
  margin-bottom: var(--space-1);
  cursor: pointer;
}

.run-history {
  padding-left: var(--space-3);
}
</style>
