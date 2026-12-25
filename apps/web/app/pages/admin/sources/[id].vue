<script setup lang="ts">
const adminTime = useAdminTime();
const locale = useLocale();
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

/** The page's tabs; each is a link, so it has an address of its own. */
const tabs = [
  { key: "overview", label: "Overview" },
  { key: "runs", label: "Runs" },
  { key: "backfills", label: "Backfills" },
  { key: "settings", label: "Settings" },
  { key: "bodies", label: "Bodies and title rules" },
  { key: "channels", label: "Recording channels" },
] as const;

type TabKey = (typeof tabs)[number]["key"];

const tab = computed<TabKey>(
  () => tabs.find((t) => t.key === route.query.tab)?.key ?? tabs[0].key,
);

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
      "Import queued. It appears under Runs once it starts.";
  } catch {
    importMessage.value = "The import couldn't be queued. Try again.";
  } finally {
    importing.value = false;
  }
}

const overview = computed(() => {
  const s = source.value!;
  const lastRun = s.runs[0];
  const meetings = s.coverageByYear.reduce((n, y) => n + y.meetings, 0);
  return [
    {
      label: "Imports on schedule",
      value: s.enabled ? "Yes" : "No, turned off",
    },
    {
      label: "Last successful import",
      value: s.lastSuccessAt ? adminTime(s.lastSuccessAt) : "Never",
    },
    {
      label: "Last run",
      value: lastRun
        ? `${lastRun.status}, ${adminTime(lastRun.startedAt)}`
        : "",
    },
    {
      label: "Meetings imported",
      value: meetings.toLocaleString(locale),
    },
    { label: "Earliest date", value: s.earliestDate ?? "Not set" },
  ];
});

const yearColumns = [
  { key: "year", label: "Year" },
  { key: "meetings", label: "Meetings", numeric: true },
];

const channelColumns = [
  { key: "bodyName", label: "Body" },
  { key: "channelId", label: "Channel" },
  { key: "titleIncludes", label: "Title contains" },
  { key: "lastCheckedAt", label: "Last checked" },
];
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

    <nav
      class="source-tabs"
      aria-label="Source sections"
      data-testid="source-tabs"
    >
      <NuxtLink
        v-for="t in tabs"
        :key="t.key"
        :to="{ query: t.key === 'overview' ? {} : { tab: t.key } }"
        :aria-current="tab === t.key ? 'page' : undefined"
        :class="{ 'source-tabs__current': tab === t.key }"
        >{{ t.label }}</NuxtLink
      >
    </nav>

    <p v-if="!source.enabled">
      Imports are off.
      <NuxtLink :to="{ query: { tab: 'settings' } }"
        >Enable imports in Settings</NuxtLink
      >
      to run this source.
    </p>
    <section v-if="tab === 'overview'" aria-labelledby="overview-heading">
      <h2 id="overview-heading">Overview</h2>
      <p class="actions">
        <button
          type="button"
          class="button"
          :disabled="importing || !source.enabled"
          @click="startImport"
        >
          Import now
        </button>
      </p>
      <p role="status">{{ importMessage }}</p>
      <p v-if="!source.runs.length">This source hasn't run yet.</p>
      <DetailList :items="overview" data-testid="source-overview" />
      <h3 id="coverage-heading">Coverage by year</h3>
      <DataTable
        v-if="source.coverageByYear.length"
        caption="Meetings imported each year, newest first"
        :columns="yearColumns"
        :rows="source.coverageByYear"
        row-key="year"
        row-header="year"
        data-testid="source-coverage"
      />
      <p v-else>No meetings imported yet.</p>
    </section>

    <section v-else-if="tab === 'runs'" aria-labelledby="runs-heading">
      <h2 id="runs-heading">Runs</h2>
      <p class="actions">
        <button
          type="button"
          class="button button--secondary"
          @click="() => refresh()"
        >
          Refresh runs
        </button>
        <NuxtLink
          :to="{ path: '/admin/activity', query: { target: source.id } }"
          data-testid="source-activity"
          >See this source's jobs in Activity</NuxtLink
        >
      </p>
      <SourceRuns :runs="source.runs" />
    </section>

    <SourceBackfills
      v-else-if="tab === 'backfills'"
      :source-id="source.id"
      :earliest-date="source.earliestDate"
      :backfills="source.backfills"
      :enabled="source.enabled"
      @changed="() => refresh()"
    />

    <section v-else-if="tab === 'settings'" aria-labelledby="settings-heading">
      <h2 id="settings-heading">Settings</h2>
      <p>
        Earliest date: {{ source.earliestDate ?? "not set" }}. Routine runs
        never list meetings before it, and a backfill moves it back.
      </p>
      <SourceForm
        :source-id="source.id"
        :initial="initial"
        :edit-version="source.editVersion"
        section="settings"
        @saved="() => refresh()"
      />
    </section>

    <section v-else-if="tab === 'bodies'" aria-labelledby="bodies-heading">
      <h2 id="bodies-heading">Bodies and title rules</h2>
      <SourceForm
        :source-id="source.id"
        :initial="initial"
        :edit-version="source.editVersion"
        section="mappings"
        @saved="() => refresh()"
      />
    </section>

    <section v-else aria-labelledby="channels-heading">
      <h2 id="channels-heading">Recording channels</h2>
      <p>
        Channels of the bodies this source maps, checked for meeting recordings.
        <NuxtLink to="/admin/recordings">Add or change channels</NuxtLink>
      </p>
      <DataTable
        v-if="source.recordingChannels.length"
        caption="Recording channels, by body"
        :columns="channelColumns"
        :rows="source.recordingChannels"
        row-key="id"
        row-header="bodyName"
        data-testid="source-channels"
      >
        <template #cell-channelId="{ row }">
          <code>{{ row.channelId }}</code>
          <template v-if="!row.enabled">
            {{ " " }}<AppTag>Off</AppTag></template
          >
        </template>
        <template #cell-titleIncludes="{ row }">
          {{ row.titleIncludes || "Any title" }}
        </template>
        <template #cell-lastCheckedAt="{ row }">
          {{ row.lastCheckedAt ? adminTime(row.lastCheckedAt) : "Not yet" }}
          <template v-if="row.lastError">: {{ row.lastError }}</template>
        </template>
      </DataTable>
      <p v-else>None of this source's bodies has a recording channel.</p>
    </section>
  </template>
</template>

<style scoped>
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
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

.source-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  margin-block: var(--space-3);
  padding-bottom: var(--space-1);
  border-bottom: 1px solid var(--color-border);
}

.source-tabs a {
  padding-block: var(--space-1);
}

.source-tabs__current {
  font-weight: var(--weight-strong);
  text-decoration: none;
  border-bottom: 3px solid var(--color-ink);
}
</style>
