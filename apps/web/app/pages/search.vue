<script setup lang="ts">
const locale = useLocale();
const route = useRoute();

const { filters, param } = await useSearchFilters();
const q = computed(() => param("q").trim());
const [{ data: found }, { data: jurisdictions }] = await Promise.all([
  useFetch("/api/search", {
    query: computed(() => route.query),
    default: () => ({
      coverage: null,
      total: 0,
      meetings: 0,
      page: 1,
      pages: 1,
      groups: [],
    }),
  }),
  useFetch("/api/search/bodies", { default: () => [] }),
]);

useHead({
  title: () => (q.value ? `Search: ${q.value}` : "Search"),
  meta: [{ name: "robots", content: "noindex" }],
});

// The canonical address drops the query, so a shared search would open empty.
const shared = [
  "q",
  "jurisdiction",
  "body",
  "meeting",
  "from",
  "to",
  "found",
  "type",
  "transcript",
  "sort",
];
const { siteUrl } = useRuntimeConfig().public;
useSeoMeta({
  ogUrl: () => {
    const used = shared.map((name) => [name, param(name)]);
    const query = new URLSearchParams(
      used.filter(([, value]) => value),
    ).toString();
    return `${siteUrl}/search${query ? `?${query}` : ""}`;
  },
});

const coverage = computed(() => found.value.coverage);
const examples = ["budget", "data center", "public hearing"];

/** Every filter in the URL, each with the search without it. */
const active = computed(() => {
  const listed = filters.value.filter((f) => param(f.name));
  // The search bar names only the narrowest place, but each one applies.
  for (const [name, noun] of [
    ["body", "body"],
    ["jurisdiction", "place"],
  ] as const) {
    const id = param(name);
    if (!id || listed.some((f) => f.name === name)) continue;
    const places = jurisdictions.value.flatMap((j) =>
      name === "body" ? j.bodies : [j],
    );
    const label = places.find((p) => p.id === id)?.name ?? `an unknown ${noun}`;
    listed.push({ name, value: id, kind: "in", label });
  }
  return listed.map((f) => ({
    name: f.name,
    label: `${f.kind} ${f.label}${f.place ? `, ${f.place}` : ""}`,
    without: {
      path: "/search",
      query: { ...route.query, [f.name]: undefined, page: undefined },
    },
  }));
});

/** Whether its place and body exist, so that saving it makes sense. */
const savable = computed(() => {
  const [body, place] = [param("body"), param("jurisdiction")];
  const known = jurisdictions.value;
  return (
    (!body || known.some((j) => j.bodies.some((b) => b.id === body))) &&
    (!place || known.some((j) => j.id === place))
  );
});

/**
 * A count with its noun, in the visitor's number format.
 * @param n The count.
 * @param noun What's counted, which takes an "s" for more than one.
 * @returns Such as "2,093 results".
 */
function count(n: number, noun: string): string {
  return `${n.toLocaleString(locale)} ${noun}${n === 1 ? "" : "s"}`;
}

/**
 * The search page with the same query and filters, on another page.
 * @param page The page number.
 * @returns A route location.
 */
function pageLink(page: number) {
  return { path: "/search", query: { ...route.query, page: String(page) } };
}
</script>

<template>
  <div v-if="q" class="search-page">
    <div class="search-page__top">
      <h1 id="results-heading" class="search-page__title">
        {{ count(found.total, "result") }} for <mark>“{{ q }}”</mark>
      </h1>
      <p v-if="found.meetings > 0" class="text-muted search-page__meetings">
        In {{ count(found.meetings, "meeting") }}
      </p>
      <ul v-if="active.length" class="active" aria-label="Active filters">
        <li v-for="f in active" :key="f.name">
          <NuxtLink :to="f.without" class="active__link">
            <span class="visually-hidden">Remove filter:</span>
            {{ f.label }}
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </NuxtLink>
        </li>
      </ul>
      <SaveSearch v-if="savable" />
    </div>

    <!--
      Folded on phones, always open beside the results on wide screens. The
      page is cached for everyone, so CSS decides, not the server.
    -->
    <details class="filters">
      <summary class="filters__summary">
        Filters<template v-if="active.length">
          ({{ active.length }} active)</template
        >
      </summary>
      <h2 class="filters__title">Filter results</h2>
      <SearchFilterForm :param="param" :jurisdictions="jurisdictions" />
    </details>

    <div class="search-page__results">
      <p v-if="coverage" class="text-muted">
        <template v-if="coverage.meetings">
          For this body and date range, the archive lists
          {{ count(coverage.meetings, "meeting") }}. Searchable records by
          meeting · Agenda items
          {{ coverage.agendaItems.toLocaleString(locale) }} · Minutes titles
          {{ coverage.minutesTitles.toLocaleString(locale) }} · Transcripts
          {{ coverage.transcripts.toLocaleString(locale) }}.
          <template v-if="coverage.transcripts < coverage.meetings">
            {{ count(coverage.meetings - coverage.transcripts, "meeting") }}
            {{
              coverage.meetings - coverage.transcripts === 1 ? "has" : "have"
            }}
            no searchable transcript.
          </template>
        </template>
        <template v-else>
          No meetings are on file for this body and date range. Coverage is
          unknown.
        </template>
        <NuxtLink :to="`/bodies/${coverage.bodyId}/coverage`"
          >Check for missing records</NuxtLink
        >.
      </p>
      <p v-else-if="param('body')" class="text-muted">
        Coverage is unknown for this body.
      </p>
      <p v-if="found.total === 0" class="lede">
        Nothing matched. Missing records can leave gaps in search results. Try
        fewer words{{ active.length ? ", or remove a filter" : "" }}. Looking
        for a government?
        <NuxtLink :to="{ path: '/find', query: { q } }"
          >Find a place called “{{ q }}”</NuxtLink
        >.
      </p>
      <p v-else-if="found.groups.length === 0">
        This page is past the last result.
        <NuxtLink :to="pageLink(1)">Go to the first page</NuxtLink>.
      </p>
      <ol v-else class="results" aria-labelledby="results-heading">
        <li
          v-for="g in found.groups"
          :key="g.meeting.id"
          class="results__group"
        >
          <SearchResultGroup :group="g" :only="Boolean(param('meeting'))" />
        </li>
      </ol>

      <nav
        v-if="found.pages > 1 && found.groups.length"
        class="pager"
        aria-label="Result pages"
      >
        <NuxtLink
          v-if="found.page > 1"
          :to="pageLink(found.page - 1)"
          rel="prev"
          >Previous page</NuxtLink
        >
        <span>Page {{ found.page }} of {{ found.pages }}</span>
        <NuxtLink
          v-if="found.page < found.pages"
          :to="pageLink(found.page + 1)"
          rel="next"
          >Next page</NuxtLink
        >
      </nav>
    </div>
  </div>
  <div v-else>
    <h1 class="search-page__title">Search the records</h1>
    <p class="lede">
      Type in the search bar above to find meetings, agenda items, minutes,
      agenda packets and transcripts by the words in them.
    </p>
    <p>
      Put words in double quotes to find them together, such as "Bull Run". You
      can filter by place, date and type of record once you have results.
    </p>
    <p class="examples">
      Try
      <NuxtLink
        v-for="example in examples"
        :key="example"
        :to="{ path: '/search', query: { q: example } }"
        >{{ example }}</NuxtLink
      >
    </p>
  </div>
</template>

<style scoped>
.search-page {
  display: grid;
  gap: var(--space-3);
}

.search-page__title,
.search-page__meetings {
  margin-bottom: var(--space-1);
}

.active {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  max-width: none;
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}

.active__link {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  min-height: 1.75rem;
  padding: 0.125rem 0.5rem;
  border-radius: var(--radius);
  background: var(--color-highlight-tint);
  color: var(--color-on-highlight-tint);
  font-size: var(--text-sm);
  text-decoration: none;
}

.active__link:hover {
  text-decoration: underline;
}

.active__link svg {
  flex: none;
  width: 0.875rem;
  height: 0.875rem;
  fill: none;
  stroke: currentcolor;
  stroke-linecap: round;
  stroke-width: 2;
}

.filters {
  padding: 0.75rem 1.25rem;
  border: var(--border-strong);
  border-radius: var(--radius-lg);
}

.filters[open] {
  padding-bottom: 1.25rem;
}

.filters__summary {
  font-weight: var(--weight-strong);
  cursor: pointer;
}

.filters[open] .filters__summary {
  margin-bottom: var(--space-2);
}

/* The summary already says it, except where the summary is hidden. */
.filters__title {
  display: none;
  margin: 0 0 var(--space-2);
  font-size: var(--text-lg);
}

@media (min-width: 60rem) {
  .search-page {
    grid-template-rows: auto 1fr;
    grid-template-columns: minmax(0, 1fr) 19rem;
    column-gap: var(--space-5);
    align-items: start;
  }

  .filters {
    grid-row: 1 / span 2;
    grid-column: 2;
  }

  /* Browsers without this keep the "Filters" control. */
  @supports selector(::details-content) {
    .filters {
      padding: 1.25rem;
    }

    .filters__summary {
      display: none;
    }

    .filters__title {
      display: block;
    }

    .filters::details-content {
      content-visibility: visible;
    }
  }
}

.results {
  max-width: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--color-border);
  list-style: none;
}

.results__group {
  padding: 1.25rem 0;
  border-bottom: 1px solid var(--color-border);
}

.pager,
.examples {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: baseline;
}

.pager {
  margin-top: var(--space-3);
}
</style>
