<script setup lang="ts">
const adminTime = useAdminTime();
const { data, refresh } = await useFetch("/api/admin/connections");

useHead({
  title: "Connected apps",
  meta: [{ name: "robots", content: "noindex" }],
});

const message = ref("");
const failure = ref("");

const columns = [
  { key: "name", label: "App" },
  { key: "access", label: "Can" },
  { key: "connectedAt", label: "Connected" },
  { key: "lastUsedAt", label: "Last signed in" },
  { key: "actions", label: "Actions" },
];

const rows = computed(() =>
  (data.value?.connections ?? []).map((c) => ({
    id: c.id,
    name: c.name || c.clientId,
    host: URL.canParse(c.clientId) ? new URL(c.clientId).host : c.clientId,
    access: describeMcpAccess(c.scopes),
    connectedAt: c.connectedAt,
    lastUsedAt: c.lastUsedAt,
  })),
);

/**
 * Disconnects an app.
 * @param id The connection.
 * @param name The app, for the message.
 * @returns Nothing.
 */
async function disconnect(id: string, name: string): Promise<void> {
  message.value = "";
  failure.value = "";
  try {
    await $fetch(`/api/admin/connections/${id}`, { method: "DELETE" });
    message.value = `Disconnected ${name}.`;
  } catch {
    failure.value = `${name} couldn't be disconnected. Try again.`;
  }
  await refresh();
}
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Connected apps' }]"
  />
  <PageHeading title="Connected apps">
    <p>
      AI apps such as Claude can look things up through this site's MCP server.
      If you let one ask for changes, each waits for you under
      <NuxtLink to="/admin/approvals">Approvals</NuxtLink>.
    </p>
  </PageHeading>
  <p v-if="message" role="status">{{ message }}</p>
  <p v-if="failure" role="alert">{{ failure }}</p>

  <DataTable
    v-if="rows.length"
    caption="Connected apps"
    :columns="columns"
    :rows="rows"
    row-key="id"
    row-header="name"
  >
    <template #cell-name="{ row }">
      {{ row.name }}<br /><span class="text-muted">{{ row.host }}</span>
    </template>
    <template #cell-connectedAt="{ row }">
      {{ adminTime(row.connectedAt) }}
    </template>
    <template #cell-lastUsedAt="{ row }">
      {{ adminTime(row.lastUsedAt) }}
    </template>
    <template #cell-actions="{ row }">
      <button
        type="button"
        class="button button--secondary"
        @click="disconnect(row.id, row.name)"
      >
        Disconnect<span class="visually-hidden"> {{ row.name }}</span>
      </button>
    </template>
  </DataTable>
  <p v-else>You haven't connected an app yet.</p>

  <h2>Connect an app</h2>
  <p>Add this address to the app as a custom connector or MCP server:</p>
  <p>
    <code class="address" data-testid="mcp-url">{{ data?.url }}</code>
  </p>
  <p>
    The app then sends you back here to sign in and choose what it can do. To
    change that later, disconnect it and connect it again.
  </p>
</template>

<style scoped>
.address {
  overflow-wrap: anywhere;
}
</style>
