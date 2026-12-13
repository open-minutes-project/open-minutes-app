<script setup lang="ts">
const locale = useLocale();
const { data: items } = await useFetch("/api/admin/press", {
  default: () => [],
});

useHead({
  title: "Press coverage",
  meta: [{ name: "robots", content: "noindex" }],
});

const columns = [
  { key: "headline", label: "Article" },
  { key: "publishedOn", label: "Published" },
  { key: "links", label: "Covers" },
];
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Press coverage' }]"
  />
  <PageHeading title="Press coverage">
    <p>
      News articles linked to the meetings, agenda items, bodies and people they
      cover. They show on those pages, apart from official records.
    </p>
  </PageHeading>

  <p>
    <NuxtLink to="/admin/press/new" class="button">Add a press item</NuxtLink>
  </p>

  <DataTable
    v-if="items.length"
    caption="Press items, newest first"
    :columns="columns"
    :rows="items"
    row-key="id"
    row-header="headline"
  >
    <template #cell-headline="{ row }">
      <NuxtLink :to="`/admin/press/${row.id}`">{{ row.headline }}</NuxtLink>
      <br /><span class="text-muted">{{ row.outlet }}</span>
    </template>
    <template #cell-publishedOn="{ row }">
      {{ formatDate(row.publishedOn, locale) }}
    </template>
    <template #cell-links="{ row }">
      <ul class="press-links">
        <li v-for="link in row.links" :key="link.id">
          {{ link.kindLabel }}:
          <NuxtLink :to="link.path">{{ link.label }}</NuxtLink>
        </li>
      </ul>
    </template>
  </DataTable>
  <p v-else>No press items yet.</p>
</template>

<style scoped>
.press-links {
  margin: 0;
  padding-left: var(--space-2);
}
</style>
