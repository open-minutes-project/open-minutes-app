<script setup lang="ts">
const { data: plugins } = await useFetch("/api/admin/plugins", {
  default: () => [],
});

useHead({
  title: "Plugins",
  meta: [{ name: "robots", content: "noindex" }],
});

const columns = [
  { key: "id", label: "Plugin" },
  { key: "running", label: "Running" },
  { key: "savedVersions", label: "Saved versions", numeric: true },
];

const rows = computed(() =>
  plugins.value.map((p) => ({
    id: p.id,
    bundled: p.bundled,
    savedVersions: p.savedVersions,
    path: `/admin/plugins/${p.id}`,
    running: p.activeVersion
      ? `Editor version ${p.activeVersion}`
      : p.bundled
        ? `Repository version ${p.version}`
        : "Nothing: no version is active",
  })),
);
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Plugins' }]"
  />
  <PageHeading title="Plugins">
    <p>
      A plugin reads one meeting platform or website. Each runs in its own
      sandbox, and reaches the web only through the site's polite fetch. Plugins
      written here run instead of the repository's copy once a version is made
      active.
    </p>
  </PageHeading>
  <p>
    <NuxtLink to="/admin/plugins/new" class="button">Write a plugin</NuxtLink>
  </p>
  <DataTable
    caption="Plugins"
    :columns="columns"
    :rows="rows"
    row-key="id"
    row-header="id"
  >
    <template #cell-id="{ row }">
      <NuxtLink :to="row.path">{{ row.id }}</NuxtLink>
      <template v-if="!row.bundled">
        {{ " " }}<AppTag tone="blue">Editor only</AppTag>
      </template>
    </template>
  </DataTable>
</template>
