<script setup lang="ts">
const { data: jurisdictions } = await useFetch("/api/jurisdictions", {
  default: () => [],
});

useHead({ title: "Jurisdictions" });

const columns = [
  { key: "name", label: "Jurisdiction" },
  { key: "classification", label: "Kind" },
  { key: "divisionName", label: "Area" },
  { key: "bodyCount", label: "Bodies", numeric: true },
];
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Home', to: '/' }, { label: 'Jurisdictions' }]"
  />
  <PageHeading title="Jurisdictions">
    <p>
      The governments whose public bodies are tracked here. Special districts
      run by another government's board are listed on their own.
    </p>
  </PageHeading>

  <DataTable
    caption="All jurisdictions"
    :columns="columns"
    :rows="jurisdictions"
    row-key="id"
    row-header="name"
  >
    <template #cell-name="{ row }">
      <NuxtLink :to="row.path">{{ row.name }}</NuxtLink>
    </template>
    <template #cell-classification="{ row }">
      {{ jurisdictionKindLabels[row.classification] }}
    </template>
  </DataTable>
</template>
