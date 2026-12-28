<script setup lang="ts">
const adminTime = useAdminTime();
const route = useRoute();
const pluginId = computed(() => String(route.params.id));

const { data: plugin, refresh } = await useFetch(
  () => `/api/admin/plugins/${pluginId.value}`,
);

if (!plugin.value?.bundledVersion && !plugin.value?.versions.length) {
  throw createError({
    statusCode: 404,
    statusMessage: "Plugin not found",
    fatal: true,
  });
}

useHead({
  title: () => `Plugin ${pluginId.value}`,
  meta: [{ name: "robots", content: "noindex" }],
});

const columns = [
  { key: "version", label: "Version" },
  { key: "status", label: "Status" },
  { key: "createdAt", label: "Saved" },
  { key: "note", label: "Note" },
];

const statusLabels = { draft: "Draft", active: "Active", retired: "Retired" };

const rows = computed(() =>
  (plugin.value?.versions ?? []).map((v) => ({
    id: v.id,
    version: v.version,
    status: v.status,
    createdAt: v.createdAt,
    note: v.note,
    path: `/admin/plugins/${pluginId.value}/versions/${v.id}`,
  })),
);

const active = computed(() =>
  plugin.value?.versions.find((v) => v.status === "active"),
);

const message = ref("");

/** Stops running the editor version, so the repository's copy runs again. */
async function deactivate(): Promise<void> {
  try {
    await $fetch(`/api/admin/plugins/${pluginId.value}/deactivate`, {
      method: "POST",
    });
    message.value = "Imports now run the repository's copy, if there is one.";
    await refresh();
  } catch {
    message.value = "That didn't work. Try again.";
  }
}
</script>

<template>
  <AppBreadcrumbs
    :items="[
      { label: 'Admin', to: '/admin' },
      { label: 'Plugins', to: '/admin/plugins' },
      { label: pluginId },
    ]"
  />
  <PageHeading :title="`Plugin ${pluginId}`">
    <p v-if="active">Imports run editor version {{ active.version }}.</p>
    <p v-else-if="plugin?.bundledVersion">
      Imports run the repository's version {{ plugin.bundledVersion }}.
    </p>
    <p v-else>No version is active, so sources using it can't import.</p>
  </PageHeading>

  <p v-if="message" role="status">{{ message }}</p>
  <p v-if="active">
    <button type="button" class="button button--secondary" @click="deactivate">
      Stop running the editor version
    </button>
  </p>

  <h2>Saved versions</h2>
  <DataTable
    v-if="rows.length"
    caption="Saved versions, newest first"
    :columns="columns"
    :rows="rows"
    row-key="id"
    row-header="version"
  >
    <template #cell-version="{ row }">
      <NuxtLink :to="row.path">{{ row.version }}</NuxtLink>
    </template>
    <template #cell-status="{ row }">
      <StatusLabel :look="row.status === 'active' ? 'plain' : 'gray'">{{
        statusLabels[row.status]
      }}</StatusLabel>
    </template>
    <template #cell-createdAt="{ row }">
      {{ adminTime(row.createdAt) }}
    </template>
    <template #cell-note="{ row }">{{ row.note ?? "" }}</template>
  </DataTable>
  <p v-else>None. The repository's copy is the only one.</p>
  <p>
    <NuxtLink
      :to="`/admin/plugins/new?plugin=${pluginId}`"
      class="button button--secondary"
    >
      Write a new version from the template
    </NuxtLink>
  </p>
  <p class="text-muted">
    To change a saved version, open it and save the edited code as a new draft.
  </p>
</template>
