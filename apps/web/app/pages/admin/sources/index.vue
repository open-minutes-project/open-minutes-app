<script setup lang="ts">
const adminTime = useAdminTime();
const { data: sources } = await useFetch("/api/admin/sources", {
  default: () => [],
});

useHead({
  title: "Sources",
  meta: [{ name: "robots", content: "noindex" }],
});

const columns = [
  { key: "name", label: "Source" },
  { key: "pluginId", label: "Plugin" },
  { key: "bodies", label: "Bodies" },
  { key: "lastSuccessAt", label: "Last successful import" },
  { key: "lastRun", label: "Last run" },
  { key: "recentFailures", label: "Recent failures", numeric: true },
];

const rows = computed(() =>
  sources.value.map((s) => ({
    ...s,
    path: `/admin/sources/${s.id}`,
    bodies: s.bodies.map((b) => b.name).join(", "),
  })),
);

const failingCount = computed(
  () => sources.value.filter((s) => s.failing).length,
);
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Sources' }]"
  />
  <PageHeading title="Sources">
    <p v-if="failingCount > 0">
      {{ failingCount }} {{ failingCount === 1 ? "source" : "sources" }} failed
      on the last run, listed first.
    </p>
    <p v-else-if="sources.length > 0">Every source's last run went fine.</p>
  </PageHeading>

  <p>
    <NuxtLink to="/admin/sources/new" class="button">Add a source</NuxtLink>
  </p>

  <DataTable
    v-if="rows.length"
    caption="Sources, failing first"
    :columns="columns"
    :rows="rows"
    row-key="id"
    row-header="name"
  >
    <template #cell-name="{ row }">
      <NuxtLink :to="row.path">{{ row.name }}</NuxtLink>
      <template v-if="!row.enabled">
        {{ " " }}<AppTag>Paused</AppTag>
      </template>
    </template>
    <template #cell-bodies="{ row }">
      {{ row.bodies || "None mapped" }}
    </template>
    <template #cell-lastSuccessAt="{ row }">
      {{ row.lastSuccessAt ? adminTime(row.lastSuccessAt) : "Never" }}
    </template>
    <template #cell-lastRun="{ row }">
      <template v-if="row.lastRun">
        <ImportStatusTag :status="row.lastRun.status" />
        {{ adminTime(row.lastRun.startedAt) }}
      </template>
      <template v-else>Not run yet</template>
    </template>
  </DataTable>
  <p v-else>No sources are configured yet.</p>
  <p class="text-muted">
    Recent failures count failed and partly failed runs among each source's last
    10.
  </p>
</template>
