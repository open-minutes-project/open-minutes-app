<script setup lang="ts">
useHead({
  title: "Add a press item",
  meta: [{ name: "robots", content: "noindex" }],
});

/** Returns to the list, where the new item shows with its links. */
async function done(): Promise<void> {
  await navigateTo("/admin/press");
}
</script>

<template>
  <AppBreadcrumbs
    :items="[
      { label: 'Admin', to: '/admin' },
      { label: 'Press coverage', to: '/admin/press' },
      { label: 'Add a press item' },
    ]"
  />
  <PageHeading title="Add a press item" />
  <PressForm @saved="done" />
</template>
