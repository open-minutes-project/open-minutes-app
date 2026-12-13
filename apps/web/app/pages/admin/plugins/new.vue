<script setup lang="ts">
const route = useRoute();
// From a plugin's page: write a version for that plugin.
const forPlugin =
  typeof route.query.plugin === "string" ? route.query.plugin : undefined;
const initialCode = forPlugin
  ? pluginTemplate.replace('"my-town"', JSON.stringify(forPlugin))
  : pluginTemplate;

useHead({
  title: "Write a plugin",
  meta: [{ name: "robots", content: "noindex" }],
});

/**
 * Opens the saved draft, where the admin can test it.
 * @param saved The draft.
 * @param saved.pluginId Its plugin.
 * @param saved.id Its version's ID.
 */
async function open(saved: { pluginId: string; id: string }): Promise<void> {
  await navigateTo(`/admin/plugins/${saved.pluginId}/versions/${saved.id}`);
}
</script>

<template>
  <AppBreadcrumbs
    :items="[
      { label: 'Admin', to: '/admin' },
      { label: 'Plugins', to: '/admin/plugins' },
      { label: 'Write a plugin' },
    ]"
  />
  <PageHeading title="Write a plugin">
    <p>
      Start from this example, which reads a made-up JSON API. Saving checks
      that the code loads; you can then test it against real settings before
      making it active.
    </p>
  </PageHeading>
  <PluginCodeForm
    :plugin-id="forPlugin"
    :initial-code="initialCode"
    @saved="open"
  />
</template>
