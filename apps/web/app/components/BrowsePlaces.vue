<script setup lang="ts">
/** Every place with records here, by state, each linking to its page. */
const { data: places, error } = await useFetch("/api/jurisdictions", {
  transform: (rows) =>
    rows.map(({ id, name, path, state, tracking }) => ({
      id,
      name,
      path,
      state,
      tracking,
    })),
});
if (import.meta.server && error.value) {
  setResponseStatus(503);
  useResponseHeader("cache-control").value = "no-store";
}

const byState = computed(() =>
  [...Map.groupBy(places.value ?? [], (place) => place.state)]
    .map(([code, rows]) => ({
      code,
      name: stateNames.get(code) ?? "Elsewhere",
      places: rows.toSorted((a, b) => a.name.localeCompare(b.name, "en")),
    }))
    .toSorted((a, b) => a.name.localeCompare(b.name, "en")),
);
</script>

<template>
  <p v-if="error" role="alert">We couldn’t load the places. Try again.</p>
  <section
    v-for="group in byState"
    v-else
    :key="group.code"
    class="browse-places"
    :aria-labelledby="`places-${group.code}`"
  >
    <h2 :id="`places-${group.code}`">{{ group.name }}</h2>
    <ul role="list">
      <li v-for="place in group.places" :key="place.id">
        <NuxtLink :to="place.path">{{ place.name }}</NuxtLink>
        <span v-if="!place.tracking" class="browse-places__note"
          >Not tracked</span
        >
      </li>
    </ul>
  </section>
</template>

<style scoped>
.browse-places {
  margin-bottom: var(--space-4);
}

.browse-places h2 {
  margin: 0 0 var(--space-1);
}

.browse-places ul {
  columns: 3 16rem;
  column-gap: var(--space-3);
  max-width: none;
  margin: 0;
  padding: 0;
  list-style: none;
}

.browse-places li {
  margin: 0;
  padding-block: 0.75rem;
  border-bottom: var(--border-strong);
  break-inside: avoid;
  overflow-wrap: anywhere;
}

.browse-places__note {
  margin-left: var(--space-1);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}
</style>
