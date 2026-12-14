<script setup lang="ts">
const locale = useLocale();
const route = useRoute();

const { data: jurisdiction } = await useFetch(
  () => `/api/jurisdictions/${route.params.id}`,
);

if (!jurisdiction.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Jurisdiction not found",
    fatal: true,
  });
}

// IDs are permanent; the slug follows the current name. Send old or missing
// slugs to the canonical URL.
if (route.path !== jurisdiction.value.path) {
  await navigateTo(jurisdiction.value.path, {
    redirectCode: 301,
    replace: true,
  });
}

useHead({ title: () => jurisdiction.value?.name ?? "Jurisdiction" });

const details = computed(() => {
  const j = jurisdiction.value!;
  return [
    { label: "Kind", value: jurisdictionKindLabels[j.classification] },
    { label: "Area", value: j.division.name },
    {
      label: "Founded",
      value: j.foundingDate ? formatDate(j.foundingDate, locale) : null,
    },
    {
      label: "Dissolved",
      value: j.dissolutionDate ? formatDate(j.dissolutionDate, locale) : null,
    },
    {
      label: "Website",
      value: j.url ? "Official website" : null,
      href: j.url ?? undefined,
    },
  ];
});

const columns = [
  { key: "name", label: "Body" },
  { key: "classification", label: "Kind" },
  { key: "parentName", label: "Part of" },
];
</script>

<template>
  <template v-if="jurisdiction">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: 'Jurisdictions', to: '/jurisdictions' },
        { label: jurisdiction.name },
      ]"
    />
    <PageHeading :title="jurisdiction.name">
      <p v-if="jurisdiction.description">{{ jurisdiction.description }}</p>
    </PageHeading>

    <DetailList :items="details" />

    <DataTable
      v-if="jurisdiction.bodies.length"
      caption="Public bodies"
      :columns="columns"
      :rows="jurisdiction.bodies"
      row-key="id"
      row-header="name"
    >
      <template #cell-name="{ row }">
        <NuxtLink :to="row.path">{{ row.name }}</NuxtLink>
        <template v-if="row.dissolutionDate">
          {{ " " }}<AppTag>Dissolved</AppTag>
        </template>
      </template>
      <template #cell-classification="{ row }">
        {{ bodyKindLabels[row.classification] }}
      </template>
      <template #cell-parentName="{ row }">
        {{ row.parentName ?? "" }}
      </template>
    </DataTable>
    <p v-else>No public bodies are recorded for this jurisdiction yet.</p>
    <ContributeLinks :about="jurisdiction.id" kind="place" />
  </template>
</template>
