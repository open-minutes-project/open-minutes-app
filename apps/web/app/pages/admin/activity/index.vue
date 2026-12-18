<script setup lang="ts">
import {
  activityKinds,
  activityQueryParams,
  activitySince,
  activityStatuses,
  activityTriggers,
  parseActivityQuery,
} from "../../../../shared/utils/activity-query.ts";

type JobAction = "imports" | "transcripts" | "links";

const route = useRoute();
const filters = computed(() => parseActivityQuery(route.query));
const query = computed(() => activityQueryParams(filters.value));

const { data: activity, refresh } = await useFetch("/api/admin/activity", {
  key: "admin-activity",
  query,
  default: () => ({ total: 0, page: 1, pageSize: 25, rows: [] }),
});

useHead({
  title: "Activity",
  meta: [{ name: "robots", content: "noindex" }],
});

useVisiblePolling(refresh);

const filtered = computed(() =>
  Boolean(
    filters.value.kind ||
    filters.value.status ||
    filters.value.trigger ||
    filters.value.target ||
    filters.value.parent ||
    filters.value.since,
  ),
);
const pageCount = computed(() =>
  activity.value.total > 0
    ? Math.ceil(activity.value.total / activity.value.pageSize)
    : 0,
);
const targetName = computed(() =>
  filters.value.target
    ? (activity.value.rows.find((row) => row.targetId === filters.value.target)
        ?.targetName ?? filters.value.target)
    : "",
);

/**
 * Activity on another page, keeping the current filters.
 * @param target The 1-based page number.
 * @returns A route location for that page.
 */
function pageLink(target: number) {
  return {
    path: "/admin/activity",
    query: activityQueryParams({ ...filters.value, page: target }),
  };
}

const busy = ref<JobAction | null>(null);
const message = ref("");
const failure = ref("");

const queuedMessages: Record<JobAction, (runs: number) => string> = {
  imports: (runs) =>
    `${runs} import ${runs === 1 ? "run" : "runs"} queued. They will start within a minute or two.`,
  transcripts: () =>
    "Transcript search queued. It will start within a minute or two.",
  links: () => "Link check queued. It will start within a minute or two.",
};

/**
 * Queues scheduled work now and refreshes the list.
 * @param job The API job name.
 */
async function runJob(job: JobAction): Promise<void> {
  busy.value = job;
  message.value = "";
  failure.value = "";
  try {
    const result = await $fetch<{ runIds: string[] }>(
      `/api/admin/jobs/${job}`,
      { method: "POST" },
    );
    message.value = queuedMessages[job](result.runIds.length);
  } catch (caught) {
    const error = caught as {
      statusCode?: number;
      status?: number;
      data?: { statusMessage?: string; data?: { error?: string } };
    };
    if ((error.statusCode ?? error.status) === 409) {
      message.value =
        error.data?.statusMessage ??
        "An equivalent job is already queued or running.";
    } else {
      failure.value =
        error.data?.data?.error ??
        error.data?.statusMessage ??
        "The job couldn't be queued. Try again.";
    }
  } finally {
    busy.value = null;
    await refresh().catch(() => {});
  }
}
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Activity' }]"
  />
  <PageHeading title="Activity">
    <p>
      Every import, transcription, transcript search and link check, newest
      first. Open a run to see its details, retry it or cancel it.
    </p>
  </PageHeading>

  <section aria-labelledby="run-now-heading" data-testid="run-now">
    <h2 id="run-now-heading">Run now</h2>
    <p class="text-muted">
      Scheduled work runs on its own. Start it sooner here.
    </p>
    <p class="run-now">
      <button
        type="button"
        class="button button--secondary"
        :disabled="busy !== null"
        data-testid="run-imports"
        @click="runJob('imports')"
      >
        Import enabled sources
      </button>
      <button
        type="button"
        class="button button--secondary"
        :disabled="busy !== null"
        data-testid="run-transcripts"
        @click="runJob('transcripts')"
      >
        Look for transcripts
      </button>
      <button
        type="button"
        class="button button--secondary"
        :disabled="busy !== null"
        data-testid="run-links"
        @click="runJob('links')"
      >
        Check links
      </button>
    </p>
    <p role="status" data-testid="run-status">{{ message }}</p>
    <p v-if="failure" role="alert" data-testid="run-error">{{ failure }}</p>
  </section>

  <h2 id="runs-heading">Runs</h2>
  <!-- A plain GET form, so filtering works without JavaScript. -->
  <form
    class="activity-filters"
    action="/admin/activity"
    method="get"
    aria-labelledby="runs-heading"
    data-testid="activity-filters"
  >
    <input
      v-if="filters.target"
      type="hidden"
      name="target"
      :value="filters.target"
    />
    <input
      v-if="filters.parent"
      type="hidden"
      name="parent"
      :value="filters.parent"
    />
    <div class="field">
      <label for="activity-kind">Kind</label>
      <select id="activity-kind" name="kind">
        <option value="">Every kind</option>
        <option
          v-for="[value, label] in activityKinds"
          :key="value"
          :value="value"
          :selected="filters.kind === value"
        >
          {{ label }}
        </option>
      </select>
    </div>
    <div class="field">
      <label for="activity-status">Status</label>
      <select id="activity-status" name="status">
        <option value="">Any status</option>
        <option
          v-for="[value, label] in activityStatuses"
          :key="value"
          :value="value"
          :selected="filters.status === value"
        >
          {{ label }}
        </option>
      </select>
    </div>
    <div class="field">
      <label for="activity-trigger">Started by</label>
      <select id="activity-trigger" name="trigger">
        <option value="">Anyone</option>
        <option
          v-for="[value, label] in activityTriggers"
          :key="value"
          :value="value"
          :selected="filters.trigger === value"
        >
          {{ label }}
        </option>
      </select>
    </div>
    <div class="field">
      <label for="activity-since">Queued</label>
      <select id="activity-since" name="since">
        <option value="">Any time</option>
        <option
          v-for="[value, label] in activitySince"
          :key="value"
          :value="value"
          :selected="filters.since === value"
        >
          {{ label }}
        </option>
      </select>
    </div>
    <button type="submit" class="button">Apply filters</button>
  </form>
  <p v-if="filters.target" data-testid="target-filter">
    Showing runs for {{ targetName }}.
    <NuxtLink
      :to="{
        path: '/admin/activity',
        query: activityQueryParams({ ...filters, target: '', page: 1 }),
      }"
      >Show every target</NuxtLink
    >
  </p>
  <p v-if="filters.parent" data-testid="parent-filter">
    Showing the parts of
    <NuxtLink :to="`/admin/activity/${filters.parent}`">one run</NuxtLink>.
    <NuxtLink
      :to="{
        path: '/admin/activity',
        query: activityQueryParams({ ...filters, parent: '', page: 1 }),
      }"
      >Show every run</NuxtLink
    >
  </p>
  <p data-testid="activity-count">
    {{ activity.total }} {{ activity.total === 1 ? "run" : "runs"
    }}{{ filtered ? " match these filters" : "" }}.
    <NuxtLink v-if="filtered" to="/admin/activity">Clear filters</NuxtLink>
  </p>

  <BackgroundJobTable
    caption="Runs, newest first"
    :rows="activity.rows"
    :empty-text="
      filtered ? 'No runs match these filters.' : 'No background work yet.'
    "
    test-id="activity-runs"
    show-kind
  />

  <nav
    v-if="pageCount > 1"
    class="pager"
    aria-label="Activity pages"
    data-testid="activity-pager"
  >
    <NuxtLink
      v-if="activity.page > 1"
      :to="pageLink(Math.min(activity.page - 1, pageCount))"
      rel="prev"
      >Previous page</NuxtLink
    >
    <span v-else class="pager__disabled" aria-disabled="true"
      >Previous page</span
    >
    <span>Page {{ activity.page }} of {{ pageCount }}</span>
    <NuxtLink
      v-if="activity.page < pageCount"
      :to="pageLink(activity.page + 1)"
      rel="next"
      >Next page</NuxtLink
    >
    <span v-else class="pager__disabled" aria-disabled="true">Next page</span>
  </nav>
</template>

<style scoped>
.run-now {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.activity-filters {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  align-items: flex-end;
  margin-bottom: var(--space-3);
}

.activity-filters .field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.activity-filters label {
  font-weight: var(--weight-label);
}

.pager {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: baseline;
  margin-top: var(--space-3);
}

.pager__disabled {
  color: var(--color-ink-muted);
}
</style>
