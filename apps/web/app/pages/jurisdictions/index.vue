<script setup lang="ts">
const { can } = useViewer();
const route = useRoute();

const { data: jurisdictions } = await useFetch("/api/jurisdictions", {
  default: () => [],
});

useHead({ title: "Places" });

const description =
  "Cities, counties and districts, the bodies that govern them, and every meeting found for each.";
useSeoMeta({ description, ogDescription: description });

const columns = [
  { key: "name", label: "Place" },
  { key: "classification", label: "Type" },
  { key: "divisionName", label: "Area" },
  { key: "bodyCount", label: "Public bodies", numeric: true },
];

/**
 * A query parameter as one string.
 * @param name The parameter.
 * @returns Its value, or `""`.
 */
function param(name: string): string {
  const value = route.query[name];
  return typeof value === "string" ? value.trim() : "";
}

// A plain GET form filters the list, so it works without JavaScript and the
// list stays scannable as it grows to thousands.
const find = computed(() => param("find"));
const kind = computed(() => param("kind"));
const kinds = computed(() =>
  [...new Set(jurisdictions.value.map((j) => j.classification))].toSorted(),
);
const shown = computed(() => {
  const words = find.value.toLowerCase().split(/\s+/u).filter(Boolean);
  return jurisdictions.value.filter((j) => {
    if (kind.value && j.classification !== kind.value) return false;
    const text = `${j.name} ${j.divisionName ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
});
const filtered = computed(() => Boolean(find.value || kind.value));
</script>

<template>
  <AppBreadcrumbs :items="[{ label: 'Home', to: '/' }, { label: 'Places' }]" />
  <PageHeading title="Places">
    <p>
      The governments whose public bodies are tracked here. Special districts
      run by another government's board are listed on their own.
    </p>
  </PageHeading>

  <form class="finder" method="get" action="/jurisdictions">
    <div class="finder__field">
      <label for="find-jurisdiction">Name or area</label>
      <input
        id="find-jurisdiction"
        name="find"
        type="search"
        :value="find"
        autocomplete="off"
      />
    </div>
    <div class="finder__field">
      <label for="find-kind">Type</label>
      <select id="find-kind" name="kind">
        <option value="">Any type</option>
        <option v-for="k in kinds" :key="k" :value="k" :selected="k === kind">
          {{ jurisdictionKindLabels[k] ?? k }}
        </option>
      </select>
    </div>
    <button type="submit" class="button">Show</button>
  </form>

  <p v-if="filtered" class="finder__count" role="status">
    Showing {{ shown.length }} of {{ jurisdictions.length }}.
    <NuxtLink to="/jurisdictions">Show all</NuxtLink>
  </p>

  <DataTable
    v-if="shown.length > 0"
    :caption="filtered ? 'Matching places' : 'All places'"
    :columns="columns"
    :rows="shown"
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
  <p v-else>No places match. Try fewer words.</p>
  <p v-if="can('propose')">
    Missing a place?
    <NuxtLink to="/places/suggest">Suggest a place</NuxtLink>
  </p>
</template>

<style scoped>
.finder {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: flex-end;
  margin-bottom: var(--space-3);
}

.finder__field {
  display: flex;
  flex: 1 1 14rem;
  flex-direction: column;
  gap: 0.25rem;
  font-weight: 700;
}

.finder__field select,
.finder__field input {
  width: 100%;
  font-weight: 400;
}

.finder__count {
  font-size: var(--text-sm);
}
</style>
