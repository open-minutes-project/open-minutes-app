<script setup lang="ts">
import {
  adminJobBudgetPause,
  formatAdminJobSummary,
} from "~/utils/admin-job-summary";
import {
  adminJobKindLabel,
  adminJobTargetLabel,
  adminJobTriggerLabel,
} from "~/utils/admin-work";

const route = useRoute();
const id = computed(() => String(route.params.id));

const { data: detail, refresh } = await useFetch(
  () => `/api/admin/activity/${id.value}`,
  { key: () => `admin-activity-${id.value}` },
);
if (!detail.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "No such run",
    fatal: true,
  });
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

// How an unfinished run is reporting; a finished one needs none of this.
const progressFacts = computed(() => {
  if (!active.value) return [];
  const { heartbeatAt, deadlineAt, cancelRequestedAt, stuck } = run.value;
  return [
    {
      label: "Last report",
      value: heartbeatAt ? adminTime(heartbeatAt) : "None yet",
    },
    {
      label: stuck ? "Stopped reporting" : "Next report due",
      value: deadlineAt
        ? `${stuck ? "Overdue since" : "By"} ${adminTime(deadlineAt)}`
        : "Not expected: it's waiting for a worker or a backfill",
    },
    {
      label: "Stop requested",
      value: cancelRequestedAt ? adminTime(cancelRequestedAt) : null,
    },
  ];
});

const facts = computed(() => [
  { label: "Kind", value: adminJobKindLabel(run.value.kind) },
  {
    label: "Target",
    value: adminJobTargetLabel(run.value),
    to: run.value.targetPath ?? undefined,
  },
  {
    label: "Part of",
    value: detail.value?.parent
      ? adminJobKindLabel(detail.value.parent.kind)
      : null,
    to: detail.value?.parent
      ? `/admin/activity/${detail.value.parent.id}`
      : undefined,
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
  ...progressFacts.value,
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
  "job_run.cancel_request": "Asked to stop",
  "job_run.mark_failed": "Marked failed",
};

const logLines = computed(() =>
  (detail.value?.log ?? []).map(
    (line) =>
      `${adminTime(line.at)}  ${line.level === "info" ? "" : `${line.level.toUpperCase()}: `}${line.message}`,
  ),
);

/** Reloads the run after an action. */
async function reload(): Promise<void> {
  await refresh().catch(() => {});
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
        <JobStatusTag :status="run.status" :stuck="run.stuck" />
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

    <RunActions
      :run="run"
      :actions="detail.actions"
      :backfill-source-id="detail.backfill?.sourceId ?? null"
      @changed="reload"
    />

    <section
      v-if="detail.childCount"
      aria-labelledby="run-parts-heading"
      data-testid="run-parts"
    >
      <h2 id="run-parts-heading">Parts</h2>
      <BackgroundJobTable
        caption="The work this run did as separate runs, oldest first"
        :rows="detail.children"
        empty-text="No parts."
        show-kind
      />
      <p v-if="detail.childCount > detail.children.length">
        Showing the first {{ detail.children.length }} of
        {{ detail.childCount }} parts.
        <NuxtLink :to="`/admin/activity?parent=${run.id}`"
          >Open all of them in Activity</NuxtLink
        >
      </p>
    </section>

    <section
      v-if="logLines.length"
      aria-labelledby="run-log-heading"
      data-testid="run-log"
    >
      <h2 id="run-log-heading">Progress</h2>
      <details class="run-log" open>
        <summary>Log ({{ logLines.length }} lines)</summary>
        <pre>{{ logLines.join("\n") }}</pre>
      </details>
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
