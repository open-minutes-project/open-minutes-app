<script setup lang="ts">
import { states } from "@pma/legal";

import {
  findParams,
  findPath,
  parseFindQuery,
  type FindView,
} from "../../shared/utils/find-query.ts";

// Each search is its own page, so the filters never change after setup.
definePageMeta({ key: (route) => route.fullPath });
const { siteUrl } = useRuntimeConfig().public;
const { can } = useViewer();
const locale = useLocale();
const filters = parseFindQuery(useRoute().query);
const { show, query: q, state, kind, includeDissolved } = filters;
const filtered = Boolean(q || state || kind || includeDissolved);
const everything = show === "all" && filtered;
const browsing = findPath(filters) === "/find";
// Browse opens with the same list as `?show=places`.
if (browsing && show === "places")
  await navigateTo("/find", { redirectCode: 301, replace: true });

/** Bodies shown above the places, with a link to the rest. */
const bodyPreviewSize = 5;

const [
  { data: found, error: placesError },
  { data: bodies, error: bodiesError },
] = await Promise.all([
  useFetch("/api/directory", {
    query: findParams(filters),
    immediate: everything || (show === "places" && !browsing),
  }),
  useFetch("/api/bodies", {
    query: findParams({ ...filters, page: 1 }),
    immediate: everything,
    transform: ({ total, rows }) => ({
      total,
      rows: rows.slice(0, bodyPreviewSize),
    }),
  }),
]);
const error = computed(() => placesError.value ?? bodiesError.value);
if (import.meta.server && error.value) {
  setResponseStatus(503);
  useResponseHeader("cache-control").value = "no-store";
}
const pageCount = computed(() =>
  found.value ? Math.ceil(found.value.total / found.value.pageSize) : 0,
);
const pageLink = (page: number) => findPath({ ...filters, page });

/** Each view's title, breadcrumb and search description. */
const views: Record<FindView, { title: string; description: string }> = {
  all: {
    title: filtered ? "Places and public bodies" : "Browse places",
    description:
      "Browse the places with public meeting records here, or look up any local government or school district in all 50 states and DC to request it.",
  },
  bodies: {
    title: "Public bodies",
    description:
      "Browse every public body tracked here by name, place and type, from city councils and county boards to school boards, commissions and committees.",
  },
  places: {
    title: "Places with public bodies",
    description:
      "Cities, counties and districts, the bodies that govern them, and every meeting found for each.",
  },
};
const { title, description } = views[show];
useHead({ title });
useSeoMeta({ description, ogDescription: description });
if (show !== "all") {
  // The canonical address drops the query, which is what names these lists.
  const canonical = `${siteUrl}${findPath({ show })}`;
  useHead({ link: [{ rel: "canonical", href: canonical }] });
  useSeoMeta({ ogUrl: canonical });
}
</script>

<template>
  <AppBreadcrumbs
    v-if="show !== 'all'"
    :items="[
      { label: 'Home', to: '/' },
      { label: 'Browse places', to: '/find' },
      { label: title },
    ]"
  />
  <PageHeading :title="title">
    <p v-if="show === 'bodies'">
      Every council, board, commission and committee listed here, in one
      alphabetical list.
    </p>
    <p v-else-if="show === 'places'">
      These places have records here. If yours isn’t listed, search all 50
      states and DC to request it.
    </p>
    <p v-else-if="!filtered">
      Open a place to see who meets there and the records we’ve found.
      <NuxtLink :to="findPath({ show: 'bodies' })"
        >All public bodies, A to Z</NuxtLink
      >
    </p>
  </PageHeading>
  <BrowsePlaces v-if="browsing" />
  <section v-if="browsing" class="look-up" aria-labelledby="look-up">
    <h2 id="look-up">Look up any local government</h2>
    <p>See whether we track it, or request it. Covers all 50 states and DC.</p>
    <PlaceFinder />
    <p v-if="can('propose')">
      Not in the directory?
      <NuxtLink to="/places/suggest">Suggest a missing place</NuxtLink>
    </p>
  </section>
  <PlaceFinder v-else :filters="filters" />
  <p v-if="!browsing" class="tools">
    <NuxtLink v-if="filtered" :to="findPath({ show })">Clear filters</NuxtLink>
    <NuxtLink
      v-if="show !== 'all' && (q || state || kind)"
      :to="findPath({ query: q, state, kind })"
      >Search all 50 states and DC</NuxtLink
    >
    <NuxtLink v-if="show !== 'bodies'" :to="findPath({ show: 'bodies' })"
      >Browse public bodies</NuxtLink
    >
    <NuxtLink v-if="show === 'bodies'" to="/find">Browse places</NuxtLink>
    <NuxtLink v-if="show === 'places' && can('propose')" to="/places/suggest"
      >Suggest a missing place</NuxtLink
    >
  </p>
  <BodyDirectory v-if="show === 'bodies'" :filters="filters" />
  <template v-else-if="browsing">
    <h2>Every local government, by state</h2>
    <ul class="states">
      <li v-for="s in states" :key="s.code">
        <NuxtLink :to="findPath({ state: s.code })">{{ s.name }}</NuxtLink>
      </li>
    </ul>
  </template>
  <p v-else-if="error" role="alert">
    We couldn’t load the directory. Try the search again.
  </p>
  <template v-else-if="found">
    <p role="status" class="count">
      <template v-if="bodies?.total">
        {{ bodies.total.toLocaleString(locale) }}
        {{ bodies.total === 1 ? "public body" : "public bodies" }} and
      </template>
      {{ found.total.toLocaleString(locale) }}
      {{ found.total === 1 ? "place" : "places" }}
      <template v-if="q"> matching “{{ q }}”</template>
      <template v-if="state"> in {{ stateNames.get(state) ?? state }}</template>
    </p>
    <template v-if="bodies?.rows.length && found.page === 1">
      <h2>Public bodies</h2>
      <ul class="places">
        <li v-for="row in bodies.rows" :key="row.id" class="place">
          <div>
            <p class="place__context">
              {{ bodyKindLabels[row.classification] ?? row.classification }} ·
              {{ row.jurisdiction.name }}
            </p>
            <h3>
              <NuxtLink :to="row.path">{{ row.name }}</NuxtLink>
            </h3>
          </div>
        </li>
      </ul>
      <p v-if="bodies.total > bodies.rows.length">
        <NuxtLink :to="findPath({ ...filters, show: 'bodies', page: 1 })"
          >See all {{ bodies.total.toLocaleString(locale) }} public
          bodies</NuxtLink
        >
      </p>
    </template>
    <h2 :class="{ 'visually-hidden': show === 'places' }">Places</h2>
    <p v-if="!found.total">
      No places match. Try a shorter name, remove the type or choose another
      state.
      <NuxtLink
        v-if="q && state"
        :to="findPath({ ...filters, state: '', page: 1 })"
        >Search every state for “{{ q }}”</NuxtLink
      >
      <NuxtLink v-if="show === 'all' && can('propose')" to="/places/suggest"
        >Suggest a missing place</NuxtLink
      >
    </p>
    <p v-else-if="!found.rows.length">
      This page is beyond the last result.
      <NuxtLink :to="pageLink(1)">Return to the first page</NuxtLink>
    </p>
    <p v-if="found.rows.length" class="order">
      {{ q ? "Closest names first, then largest" : "Largest first" }}. School
      districts are placed by number of students.
    </p>
    <ul v-if="found.rows.length" class="places">
      <li
        v-for="row in found.rows"
        :key="row.jurisdictionId ?? row.censusId!"
        class="place"
      >
        <div>
          <p class="place__context">
            {{ jurisdictionKindLabels[row.kind] }} ·
            {{ placeLocation(row.kind, row.state, row.countyArea) }}
          </p>
          <h3>
            <NuxtLink v-if="row.path" :to="row.path">{{ row.name }}</NuxtLink>
            <template v-else>{{ directoryLabel(row.name) }}</template>
          </h3>
          <p
            v-if="
              placeSize(row, locale) ||
              row.activity ||
              row.parent ||
              row.website
            "
            class="place__detail"
          >
            <span v-if="placeSize(row, locale)">{{
              placeSize(row, locale)
            }}</span>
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
          <span v-if="row.tracking">Tracking meetings</span>
          <span v-else-if="row.active" class="text-muted">Not tracked</span>
          <AppTag v-if="!row.active">Dormant</AppTag>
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
  <p v-if="show === 'all'" class="source">
    This directory combines our local records with the
    <a
      href="https://www.census.gov/data/datasets/2026/econ/gus/public-use-files.html"
      rel="external noreferrer"
      >U.S. Census Bureau’s {{ found?.release }} Government Units Listing</a
    >. A listing describes a government. It may have several public bodies, and
    only some have meeting records here. A place may extend beyond the county
    shown. The Census list omits territories and may miss tribal nations. Listed
    websites may be out of date.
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

.look-up {
  margin-block: var(--space-5);
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--color-paper-muted);
}

.look-up h2 {
  margin: 0 0 0.25rem;
}

.look-up > p {
  font-size: var(--text-sm);
}

.look-up > :last-child {
  margin-bottom: 0;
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
  columns: 4 8rem;
  column-gap: var(--space-3);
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

.place h3 {
  margin: 0.25rem 0 0;
  font-size: var(--text-base);
}

.place__context,
.place__detail,
.order,
.source {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.order {
  margin-bottom: var(--space-3);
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
