<script setup lang="ts">
useHead({
  title: "Add a source",
  meta: [{ name: "robots", content: "noindex" }],
});

/**
 * Opens the new source's page.
 * @param id The new source's ID.
 */
async function open(id: string): Promise<void> {
  await navigateTo(`/admin/sources/${id}`);
}
</script>

<template>
  <AppBreadcrumbs
    :items="[
      { label: 'Admin', to: '/admin' },
      { label: 'Sources', to: '/admin/sources' },
      { label: 'Add a source' },
    ]"
  />
  <PageHeading title="Add a source" />
  <SourceForm @saved="open" />
</template>
