<script setup lang="ts">
const adminTime = useAdminTime();
const route = useRoute();
const sourceId = computed(() => String(route.params.id));

const { data: source, refresh } = await useFetch(
  () => `/api/admin/sources/${sourceId.value}`,
);

if (!source.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Source not found",
    fatal: true,
  });
}

useHead({
  title: () => source.value?.name ?? "Source",
  meta: [{ name: "robots", content: "noindex" }],
});

const initial = computed(() => {
  const s = source.value!;
  return {
    pluginId: s.pluginId,
    name: s.name,
    config: JSON.stringify(JSON.parse(s.config), null, 2),
    enabled: s.enabled,
    lookbackDays: s.lookbackDays,
    lookaheadDays: s.lookaheadDays,
    alertAfterRuns: s.alertAfterRuns,
    expectsMeetings: s.expectsMeetings,
    bodies: s.bodies.map(({ scheme, value, bodyId }) => ({
      scheme,
      value,
      bodyId,
    })),
    titleRules: s.titleRules.map((r) => ({
      titleIncludes: r.titleIncludes,
      bodyId: r.bodyId ?? "",
    })),
  };
});

const importMessage = ref("");
const importing = ref(false);

/** Queues a manual import; the ingest Worker runs it shortly. */
async function startImport(): Promise<void> {
  importing.value = true;
  try {
    await $fetch(`/api/admin/sources/${sourceId.value}/import`, {
      method: "POST",
    });
    importMessage.value =
      "Import queued. It appears under runs once it starts; refresh to check.";
  } catch {
    importMessage.value = "The import couldn't be queued. Try again.";
  } finally {
    importing.value = false;
  }
}

const runColumns = [
  { key: "startedAt", label: "Started" },
  { key: "trigger", label: "Trigger" },
  { key: "status", label: "Status" },
  { key: "meetingsListed", label: "Listed", numeric: true },
  { key: "meetingsCreated", label: "New", numeric: true },
  { key: "meetingsUpdated", label: "Updated", numeric: true },
  { key: "meetingsFailed", label: "Failed", numeric: true },
  { key: "versionsAdded", label: "New versions", numeric: true },
  { key: "errors", label: "Errors" },
];

const triggerLabels: Record<string, string> = {
  schedule: "Scheduled",
  manual: "Manual",
  replay: "Replay",
};
</script>

<template>
  <template v-if="source">
    <AppBreadcrumbs
      :items="[
        { label: 'Admin', to: '/admin' },
        { label: 'Sources', to: '/admin/sources' },
        { label: source.name },
      ]"
    />
    <PageHeading :title="source.name" :caption="`Plugin ${source.pluginId}`">
      <p>
        Last successful import:
        {{ source.lastSuccessAt ? adminTime(source.lastSuccessAt) : "never" }}.
      </p>
    </PageHeading>

    <div v-if="source.openAlert" class="alert" role="status">
      <p>
        <strong>
          {{
            source.openAlert.kind === "failing"
              ? "This source is failing."
              : "This source keeps listing no meetings."
          }}
        </strong>
        Alert opened {{ adminTime(source.openAlert.openedAt) }};
        {{
          source.openAlert.notifiedAt
            ? "the admins were emailed."
            : "the email hasn't been sent yet."
        }}
        It closes after the next healthy run.
      </p>
    </div>

    <p class="actions">
      <button
        type="button"
        class="button"
        :disabled="importing"
        @click="startImport"
      >
        Import now
      </button>
      {{ " " }}
      <button
        type="button"
        class="button button--secondary"
        @click="() => refresh()"
      >
        Refresh runs
      </button>
    </p>
    <p role="status">{{ importMessage }}</p>

    <h2>Runs</h2>
    <p>
      <NuxtLink
        :to="{ path: '/admin/activity', query: { target: source.id } }"
        data-testid="source-activity"
        >See this source's jobs in Activity</NuxtLink
      >, with retries and cancelling.
    </p>
    <DataTable
      v-if="source.runs.length"
      caption="Latest import runs, newest first"
      :columns="runColumns"
      :rows="source.runs"
      row-key="id"
      row-header="startedAt"
    >
      <template #cell-startedAt="{ row }">
        {{ adminTime(row.startedAt) }}
      </template>
      <template #cell-trigger="{ row }">
        {{
          row.backfillId
            ? "Backfill"
            : (triggerLabels[row.trigger] ?? row.trigger)
        }}
      </template>
      <template #cell-status="{ row }">
        <ImportStatusTag :status="row.status" />
      </template>
      <template #cell-errors="{ row }">
        <details v-if="row.errors.length">
          <summary>
            {{ row.errors.length }}
            {{ row.errors.length === 1 ? "error" : "errors" }}
          </summary>
          <ul class="errors">
            <li v-for="(error, index) in row.errors" :key="index">
              <code v-if="error.ref">{{ error.ref }}</code>
              {{ error.message }}
            </li>
          </ul>
        </details>
        <template v-else>None</template>
      </template>
    </DataTable>
    <p v-else>This source hasn't run yet.</p>

    <SourceBackfills
      :source-id="source.id"
      :earliest-date="source.earliestDate"
      :backfills="source.backfills"
      @changed="() => refresh()"
    />

    <h2>Settings</h2>
    <SourceForm
      :source-id="source.id"
      :initial="initial"
      @saved="() => refresh()"
    />
  </template>
</template>

<style scoped>
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.alert {
  margin-block: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}

.alert p {
  margin: 0;
}

.errors {
  margin: var(--space-1) 0 0;
  padding-left: var(--space-3);
  font-size: var(--text-sm);
}
</style>
