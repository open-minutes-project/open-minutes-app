<script setup lang="ts">
import { states } from "@pma/legal";

definePageMeta({ key: (route) => route.fullPath });
const route = useRoute();
const { can } = useViewer();
const locale = useLocale();
const value = (key: string) => {
  const v = route.query[key];
  return typeof v === "string" ? v.trim() : "";
};
const filters = {
  q: value("q").slice(0, 200),
  state: value("state").toLowerCase(),
  kind: value("kind"),
};
const filtered = Boolean(filters.q || filters.state || filters.kind);
const { data: found, error } = await useFetch("/api/directory", {
  query: { ...filters, page: value("page") || "1" },
  immediate: filtered,
});
if (import.meta.server && error.value) {
  setResponseStatus(503);
  useResponseHeader("cache-control").value = "no-store";
}
const pageCount = computed(() =>
  found.value ? Math.ceil(found.value.total / found.value.pageSize) : 0,
);
const pageLink = (page: number) => ({
  path: "/find",
  query: { ...filters, page },
});
const description =
  "Find local governments and school districts across all 50 states and DC. Check meeting coverage or request a public body.";
useHead({ title: "Find a place" });
useSeoMeta({ description, ogDescription: description });
</script>

<template>
  <PageHeading title="Find a place">
    <p v-if="!filtered">
      Search local governments and school districts across all 50 states and DC.
      You can request coverage for a council, board or commission where we don’t
      track meetings yet.
    </p>
  </PageHeading>
  <PlaceFinder v-bind="filters" />
  <p class="tools">
    <NuxtLink v-if="filtered" to="/find">Clear filters</NuxtLink>
    <NuxtLink to="/bodies">Browse public bodies</NuxtLink>
  </p>
  <template v-if="!filtered">
    <h2>Browse by state</h2>
    <ul class="states">
      <li v-for="s in states" :key="s.code">
        <NuxtLink :to="{ path: '/find', query: { state: s.code } }">{{
          s.name
        }}</NuxtLink>
      </li>
    </ul>
  </template>
  <p v-else-if="error" role="alert">
    We couldn’t load the directory. Try the search again.
  </p>
  <template v-else-if="found">
    <p role="status" class="count">
      {{ found.total.toLocaleString(locale) }}
      {{ found.total === 1 ? "place" : "places" }}
      <template v-if="filters.q"> matching “{{ filters.q }}”</template>
      <template v-if="filters.state">
        in {{ stateNames.get(filters.state) ?? filters.state }}</template
      >
    </p>
    <p v-if="!found.total">
      Try a shorter name, remove the type or choose another state.
      <NuxtLink v-if="can('propose')" to="/places/suggest"
        >Suggest a missing place</NuxtLink
      >
    </p>
    <p v-else-if="!found.rows.length">
      This page is beyond the last result.
      <NuxtLink :to="pageLink(1)">Return to the first page</NuxtLink>
    </p>
    <ul v-else class="places">
      <li
        v-for="row in found.rows"
        :key="row.jurisdictionId ?? row.censusId!"
        class="place"
      >
        <div>
          <p class="place__context">
            {{ jurisdictionKindLabels[row.kind] }} ·
            {{ stateNames.get(row.state) ?? row.state }}
            <template v-if="row.countyArea">
              · County area of {{ directoryLabel(row.countyArea) }}</template
            >
          </p>
          <h2>
            <NuxtLink v-if="row.path" :to="row.path">{{ row.name }}</NuxtLink>
            <template v-else>{{ directoryLabel(row.name) }}</template>
          </h2>
          <p
            v-if="row.activity || row.parent || row.website"
            class="place__detail"
          >
            <span v-if="row.activity">{{
              directoryLabel(row.activity.replace(/^\d+\s*-\s*/u, ""))
            }}</span>
            <span v-if="row.parent"
              >Part of {{ directoryLabel(row.parent) }}</span
            >
            <a
              v-if="row.website"
              :href="row.website"
              rel="external noopener noreferrer nofollow"
              >Census-listed website<span class="visually-hidden">
                for {{ row.name }}</span
              ></a
            >
          </p>
        </div>
        <div class="place__actions">
          <AppTag v-if="row.tracking" tone="green">Tracking meetings</AppTag>
          <AppTag v-else-if="row.active">Not tracked</AppTag>
          <AppTag v-if="!row.active" tone="yellow">Dormant</AppTag>
          <NuxtLink v-if="row.path" :to="row.path"
            >View public bodies<span class="visually-hidden">
              in {{ row.name }}</span
            ></NuxtLink
          >
          <NuxtLink
            v-if="
              row.active &&
              row.censusId &&
              !row.tracking &&
              can('review') &&
              !row.path
            "
            :to="{
              path: '/admin/jurisdictions/new',
              query: { census: row.censusId },
            }"
            >Set up this place<span class="visually-hidden">
              for {{ row.name }}</span
            ></NuxtLink
          >
          <NuxtLink
            v-else-if="row.active && row.censusId && !row.tracking"
            :to="{ path: '/request-tracking', query: { census: row.censusId } }"
          >
            Request tracking<span class="visually-hidden">
              for {{ row.name }} in {{ row.state }}</span
            >
          </NuxtLink>
        </div>
      </li>
    </ul>
    <nav
      v-if="pageCount > 1 && found.rows.length"
      aria-label="Place directory pages"
      class="tools pages"
    >
      <NuxtLink v-if="found.page > 1" :to="pageLink(found.page - 1)" rel="prev"
        >Previous page</NuxtLink
      >
      <span>Page {{ found.page }} of {{ pageCount }}</span>
      <NuxtLink
        v-if="found.page < pageCount"
        :to="pageLink(found.page + 1)"
        rel="next"
        >Next page</NuxtLink
      >
    </nav>
  </template>
  <p class="source">
    This directory combines our local records with the
    <a
      href="https://www.census.gov/data/datasets/2026/econ/gus/public-use-files.html"
      rel="external noreferrer"
      >U.S. Census Bureau’s {{ found?.release }} Government Units Listing</a
    >. A listing describes a government. It may have several public bodies, and
    only some have meeting records here. County areas are approximate. The
    Census list omits territories and may miss tribal nations. Listed websites
    may be out of date.
  </p>
</template>

<style scoped>
.tools,
.place__detail,
.place__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  font-size: var(--text-sm);
}

.count {
  margin: var(--space-4) 0 var(--space-2);
  font-weight: var(--weight-strong);
  overflow-wrap: anywhere;
}

.states,
.places {
  max-width: none;
  list-style: none;
  padding: 0;
}

.states {
  columns: 4 12rem;
  column-gap: var(--space-4);
}

.states li {
  margin: 0;
  break-inside: avoid;
}

.states a {
  display: block;
  padding-block: 0.65rem;
  border-bottom: var(--border-strong);
}

.place {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  padding-block: var(--space-3);
  border-top: var(--border-strong);
  overflow-wrap: anywhere;
}

.place h2 {
  margin: 0.25rem 0 0;
  font-size: var(--text-xl);
}

.place__context,
.place__detail,
.source {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.place__detail {
  margin-top: var(--space-1);
}

.place__actions {
  flex: none;
  flex-direction: column;
  align-items: end;
}

.pages {
  justify-content: center;
}

.source {
  margin-top: var(--space-5);
  max-width: 80ch;
}

@media (max-width: 40rem) {
  .place {
    align-items: start;
    flex-direction: column;
  }
  .place__actions {
    flex-direction: row;
    align-items: center;
  }
}
</style>
