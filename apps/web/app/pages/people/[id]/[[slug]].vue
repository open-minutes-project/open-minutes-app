<script setup lang="ts">
const locale = useLocale();
const route = useRoute();

const { data: person } = await useFetch(() => `/api/people/${route.params.id}`);

if (!person.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Person not found",
    fatal: true,
  });
}

// IDs are permanent; the slug follows the current name.
if (route.path !== person.value.path) {
  await navigateTo(person.value.path, { redirectCode: 301, replace: true });
}

useHead({ title: () => person.value?.name ?? "Person" });

const description = computed(
  () => `${person.value?.name}'s seats on public bodies, from their records.`,
);
useSeoMeta({ description, ogDescription: description });

const details = computed(() => [
  {
    label: "Website",
    value: person.value?.url ? "Official page" : null,
    href: person.value?.url ?? undefined,
  },
]);

const columns = [
  { key: "body", label: "Public body" },
  { key: "role", label: "Role" },
  { key: "onBehalfOf", label: "Representing" },
  { key: "span", label: "Served" },
];

const rows = computed(() =>
  (person.value?.memberships ?? []).map((m) => ({
    id: m.id,
    body: m.body,
    jurisdiction: m.jurisdiction,
    role: m.role,
    onBehalfOf: m.onBehalfOf?.name ?? "",
    span: servedSpan(m.startDate, m.endDate),
  })),
);

/**
 * Describes when a seat was held.
 * @param start Start date, if known.
 * @param end End date, or null while held.
 * @returns Such as "January 2025 to now" or "Current".
 */
function servedSpan(start: string | null, end: string | null): string {
  const to = end ? formatDate(end, locale) : "now";
  if (start) return `${formatDate(start, locale)} to ${to}`;
  return end ? `Until ${to}` : "Current";
}
</script>

<template>
  <template v-if="person">
    <AppBreadcrumbs
      :items="[{ label: 'Home', to: '/' }, { label: person.name }]"
    />
    <PageHeading :title="person.name" />

    <DetailList :items="details" />

    <DataTable
      v-if="rows.length > 0"
      caption="Serves on"
      :columns="columns"
      :rows="rows"
      row-key="id"
      row-header="body"
    >
      <template #cell-body="{ row }">
        <NuxtLink :to="row.body.path">{{ row.body.name }}</NuxtLink>
        <span class="text-muted"> ({{ row.jurisdiction.name }})</span>
      </template>
    </DataTable>
    <p v-else>We don't have any seats on record for this person.</p>

    <PressCoverage :about="person.id" />
  </template>
</template>
