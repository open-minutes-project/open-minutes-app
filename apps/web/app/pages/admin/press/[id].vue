<script setup lang="ts">
const adminTime = useAdminTime();
const route = useRoute();
const pressId = computed(() => String(route.params.id));

const { data: item } = await useFetch(
  () => `/api/admin/press/${pressId.value}`,
);

if (!item.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Press item not found",
    fatal: true,
  });
}

useHead({
  title: () => item.value?.headline ?? "Press item",
  meta: [{ name: "robots", content: "noindex" }],
});

const initial = computed(() => {
  const i = item.value!;
  return {
    url: i.url,
    headline: i.headline,
    outlet: i.outlet,
    author: i.author ?? "",
    publishedOn: i.publishedOn,
    archiveUrl: i.archiveUrl ?? "",
    links: i.links.map((l) => l.path),
  };
});

const columns = [
  { key: "label", label: "Page" },
  { key: "addedBy", label: "Added by" },
  { key: "addedAt", label: "Added" },
];

const deleteProblem = ref("");

/** Deletes the item and its links, then returns to the list. */
async function remove(): Promise<void> {
  deleteProblem.value = "";
  try {
    await $fetch(`/api/admin/press/${pressId.value}`, { method: "DELETE" });
    await navigateTo("/admin/press");
  } catch {
    deleteProblem.value = "The press item couldn't be deleted. Try again.";
  }
}

/** Returns to the list once saved. */
async function done(): Promise<void> {
  await navigateTo("/admin/press");
}
</script>

<template>
  <template v-if="item">
    <AppBreadcrumbs
      :items="[
        { label: 'Admin', to: '/admin' },
        { label: 'Press coverage', to: '/admin/press' },
        { label: item.headline },
      ]"
    />
    <PageHeading :title="item.headline" :caption="item.outlet">
      <p class="text-muted">
        Added by {{ item.addedBy ?? "a former admin" }} on
        {{ adminTime(item.createdAt) }}.
      </p>
    </PageHeading>

    <DataTable
      v-if="item.links.length"
      caption="Linked pages"
      :columns="columns"
      :rows="item.links"
      row-key="id"
      row-header="label"
    >
      <template #cell-label="{ row }">
        {{ row.kindLabel }}:
        <NuxtLink :to="row.path">{{ row.label }}</NuxtLink>
      </template>
      <template #cell-addedBy="{ row }">
        {{ row.addedBy ?? "A former admin" }}
      </template>
      <template #cell-addedAt="{ row }">
        {{ adminTime(row.addedAt) }}
      </template>
    </DataTable>

    <h2>Edit</h2>
    <PressForm :press-id="pressId" :initial="initial" @saved="done" />

    <h2>Delete</h2>
    <p>Removes the article and its links from every page.</p>
    <p v-if="deleteProblem" role="alert">{{ deleteProblem }}</p>
    <button type="button" class="button button--secondary" @click="remove">
      Delete press item
    </button>
  </template>
</template>
