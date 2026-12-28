<script setup lang="ts">
const locale = useLocale();
const route = useRoute();

const { data: jurisdiction } = await useFetch(
  () => `/api/jurisdictions/${route.params.id}`,
);

if (!jurisdiction.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Page not found",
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

/**
 * Adds the state to a place's name, unless the name already has it.
 * @param name The place or area.
 * @returns Such as "City of Portland, Oregon".
 */
function inState(name: string): string {
  const state = jurisdiction.value?.state;
  return state && !name.includes(state) ? `${name}, ${state}` : name;
}

useHead({
  title: () =>
    jurisdiction.value ? inState(jurisdiction.value.name) : "Place",
});

const { siteUrl } = useRuntimeConfig().public;
const description = computed(() => {
  const j = jurisdiction.value!;
  const name = inState(j.name);
  if (!j.description) {
    return `Public bodies of ${name} and their meetings: agendas, minutes, recordings and transcripts.`;
  }
  return j.state && !j.description.includes(j.state)
    ? `${name}. ${j.description}`
    : j.description;
});
useSeoMeta({ description, ogDescription: description });
useStructuredData(() => {
  const j = jurisdiction.value!;
  return {
    "@type": "AdministrativeArea",
    name: j.name,
    description: description.value,
    url: `${siteUrl}${j.path}`,
    sameAs: j.url ?? undefined,
  };
});

const details = computed(() => {
  const j = jurisdiction.value!;
  return [
    { label: "Type", value: jurisdictionKindLabels[j.classification] },
    { label: "Area", value: inState(j.division.name) },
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
  { key: "name", label: "Name" },
  { key: "classification", label: "Type" },
  { key: "parentName", label: "Part of" },
];
</script>

<template>
  <template v-if="jurisdiction">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: 'Places', to: '/find?show=places' },
        { label: jurisdiction.name },
      ]"
    />
    <PageHeading :title="jurisdiction.name">
      <p v-if="jurisdiction.description">{{ jurisdiction.description }}</p>
    </PageHeading>

    <ChangedNotice />

    <DetailList :items="details" />

    <DataTable
      v-if="jurisdiction.bodies.length"
      caption="Who meets here"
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
    <p v-else>We don't follow any of its public bodies yet.</p>
    <AdminControls :about="jurisdiction.id" kind="place" />
    <ContributeLinks :about="jurisdiction.id" kind="place" />
  </template>
</template>
