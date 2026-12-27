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

useHead({ title: () => jurisdiction.value?.name ?? "Place" });

const { siteUrl } = useRuntimeConfig().public;
const description = computed(() => {
  const j = jurisdiction.value!;
  return (
    j.description ??
    `Public bodies of ${j.name} and their meetings: agendas, minutes, recordings and transcripts.`
  );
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
