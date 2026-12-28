<script setup lang="ts">
const adminTime = useAdminTime();
const route = useRoute();
const pluginId = computed(() => String(route.params.id));
const versionId = computed(() => String(route.params.versionId));

const { data: version, refresh } = await useFetch(
  () => `/api/admin/plugins/${pluginId.value}/versions/${versionId.value}`,
);

if (!version.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Version not found",
    fatal: true,
  });
}

useHead({
  title: () => `${pluginId.value} ${version.value?.version ?? ""}`,
  meta: [{ name: "robots", content: "noindex" }],
});

const statusLabels = { draft: "Draft", active: "Active", retired: "Retired" };
const message = ref("");

/** Makes this version the one imports run. */
async function activate(): Promise<void> {
  try {
    await $fetch(
      `/api/admin/plugins/${pluginId.value}/versions/${versionId.value}/activate`,
      { method: "POST" },
    );
    message.value = "Active. The next import of each source runs this code.";
    await refresh();
  } catch (caught) {
    const form = secondFactorForm(caught, route.fullPath);
    if (form) await navigateTo(form);
    else message.value = "That didn't work. Try again.";
  }
}

/**
 * Opens a newly saved version, or says nothing changed.
 * @param saved The save's result.
 * @param saved.id The version's ID.
 * @param saved.created Whether the code was new.
 */
async function opened(saved: { id: string; created: boolean }): Promise<void> {
  if (!saved.created && saved.id === versionId.value) {
    message.value = "The code is unchanged, so nothing new was saved.";
    return;
  }
  await navigateTo(`/admin/plugins/${pluginId.value}/versions/${saved.id}`);
}
</script>

<template>
  <AppBreadcrumbs
    :items="[
      { label: 'Admin', to: '/admin' },
      { label: 'Plugins', to: '/admin/plugins' },
      { label: pluginId, to: `/admin/plugins/${pluginId}` },
      { label: `Version ${version?.version}` },
    ]"
  />
  <PageHeading :title="`${pluginId} version ${version?.version}`" />
  <DetailList
    v-if="version"
    :items="[
      { label: 'Status', value: statusLabels[version.status] },
      { label: 'Saved', value: adminTime(version.createdAt) },
      {
        label: 'Made active',
        value: version.activatedAt ? adminTime(version.activatedAt) : 'Never',
      },
      { label: 'Note', value: version.note ?? 'None' },
      { label: 'SHA-256', value: version.sha256 },
    ]"
  />
  <p v-if="message" role="status">{{ message }}</p>
  <p v-if="version?.status !== 'active'">
    <button type="button" class="button" @click="activate">
      Make this version active
    </button>
  </p>

  <h2>Test it</h2>
  <p>
    Runs the code in a sandbox: lists meetings in the dates given and reads the
    first. Nothing is saved but the test's outcome.
  </p>
  <PluginTestForm
    :plugin-id="pluginId"
    :version-id="versionId"
    @tested="refresh"
  />

  <h2>Edit as a new version</h2>
  <p>Versions never change once saved. Changes here save a new draft.</p>
  <PluginCodeForm
    v-if="version"
    :plugin-id="pluginId"
    :initial-code="version.code"
    submit-label="Save as a new draft"
    @saved="opened"
  />
</template>
