<script setup lang="ts">
const route = useRoute();

/**
 * Reads one query parameter as a string.
 * @param name The parameter.
 * @returns Its first value, or an empty string.
 */
function param(name: string): string {
  const value = route.query[name];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first : "";
}

const q = computed(() => param("q").trim());
const form = computed(() => ({
  q: param("q"),
  jurisdiction: param("jurisdiction"),
  body: param("body"),
  from: param("from"),
  to: param("to"),
  type: param("type"),
  sort: param("sort"),
}));

const { data: found } = await useFetch("/api/search", {
  query: computed(() => route.query),
  default: () => ({ total: 0, page: 1, pageSize: 20, results: [] }),
});

const { data: jurisdictions } = await useFetch("/api/search/bodies", {
  default: () => [],
});

useHead({
  title: () => (q.value ? `Search: ${q.value}` : "Search"),
  meta: [{ name: "robots", content: "noindex" }],
});

const documentTypes = Object.entries(artifactTypeLabels).filter(
  ([type]) => type !== "video" && type !== "audio",
);

const kindLabels: Record<string, string> = {
  meeting: "Meeting",
  agenda_item: "Agenda item",
};

const pageCount = computed(() =>
  Math.max(1, Math.ceil(found.value.total / found.value.pageSize)),
);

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
  <AppBreadcrumbs :items="[{ label: 'Home', to: '/' }, { label: 'Search' }]" />
  <PageHeading title="Search">
    <p>Find meetings, agenda items and documents by the words in them.</p>
  </PageHeading>

  <!-- A plain GET form, so search works without JavaScript. -->
  <form class="search-form" action="/search" method="get" role="search">
    <div class="field field--query">
      <label for="search-q">Search for</label>
      <p id="search-q-hint" class="hint">
        Put words in double quotes to find them together, such as "Bull Run".
      </p>
      <div class="query-row">
        <input
          id="search-q"
          name="q"
          type="search"
          :value="form.q"
          aria-describedby="search-q-hint"
          maxlength="200"
        />
        <button type="submit" class="button">Search</button>
      </div>
    </div>

    <fieldset class="filters">
      <legend>Filter results</legend>
      <div class="field">
        <label for="search-jurisdiction">Jurisdiction</label>
        <select id="search-jurisdiction" name="jurisdiction">
          <option value="">Any jurisdiction</option>
          <option
            v-for="j in jurisdictions"
            :key="j.id"
            :value="j.id"
            :selected="form.jurisdiction === j.id"
          >
            {{ j.name }}
          </option>
        </select>
      </div>
      <div class="field">
        <label for="search-body">Body</label>
        <select id="search-body" name="body">
          <option value="">Any body</option>
          <optgroup v-for="j in jurisdictions" :key="j.id" :label="j.name">
            <option
              v-for="b in j.bodies"
              :key="b.id"
              :value="b.id"
              :selected="form.body === b.id"
            >
              {{ b.name }}
            </option>
          </optgroup>
        </select>
      </div>
      <div class="field">
        <label for="search-from">Meetings from</label>
        <input id="search-from" name="from" type="date" :value="form.from" />
      </div>
      <div class="field">
        <label for="search-to">Meetings to</label>
        <input id="search-to" name="to" type="date" :value="form.to" />
      </div>
      <div class="field">
        <label for="search-type">Document type</label>
        <select id="search-type" name="type">
          <option value="">Any result</option>
          <option
            v-for="[type, label] in documentTypes"
            :key="type"
            :value="type"
            :selected="form.type === type"
          >
            {{ label }} documents only
          </option>
        </select>
      </div>
      <div class="field">
        <label for="search-sort">Order</label>
        <select id="search-sort" name="sort">
          <option value="">Best match first</option>
          <option value="newest" :selected="form.sort === 'newest'">
            Latest meetings first
          </option>
        </select>
      </div>
    </fieldset>
  </form>

  <template v-if="q">
    <h2 id="results-heading">
      {{ found.total === 1 ? "1 result" : `${found.total} results` }}
      for “{{ q }}”
    </h2>
    <p v-if="found.total === 0">
      Nothing matched. Try fewer words, or remove a filter.
    </p>
    <ol
      v-else
      class="results"
      aria-labelledby="results-heading"
      :start="(found.page - 1) * found.pageSize + 1"
    >
      <li v-for="r in found.results" :key="r.id" class="result">
        <p class="result__kind">
          <AppTag :tone="r.kind === 'artifact' ? 'blue' : 'gray'">
            {{
              r.artifactType
                ? artifactTypeLabels[r.artifactType]
                : kindLabels[r.kind]
            }}
          </AppTag>
          <span v-if="r.agendaNumber" class="text-muted">
            Item {{ r.agendaNumber }}</span
          >
        </p>
        <h3 class="result__title">
          <NuxtLink :to="r.path"
            ><HighlightedText :segments="r.title"
          /></NuxtLink>
        </h3>
        <p v-if="r.excerpt" class="result__excerpt">
          <HighlightedText :segments="r.excerpt" />
        </p>
        <p class="result__meeting text-muted">
          <template v-if="r.meeting.bodyName"
            >{{ r.meeting.bodyName }},
          </template>
          <template v-if="r.kind !== 'meeting'">
            <NuxtLink :to="r.meetingPath">{{ r.meeting.title }}</NuxtLink>,
          </template>
          {{ formatMeetingDate(r.meeting.startAt, r.meeting.timeZone) }}
        </p>
      </li>
    </ol>

    <nav v-if="pageCount > 1" class="pager" aria-label="Result pages">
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
</template>

<style scoped>
.search-form {
  margin-bottom: var(--space-4);
}

.field label {
  display: block;
  margin-bottom: var(--space-1);
  font-weight: 700;
}

.hint {
  margin-bottom: var(--space-1);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.query-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  max-width: 40rem;
}

.query-row input {
  flex: 1 1 16rem;
}

.field select,
.filters .field input {
  width: 100%;
}

.filters {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
  gap: var(--space-2) var(--space-3);
  margin: var(--space-3) 0 0;
  padding: var(--space-2) var(--space-3) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-paper);
  box-shadow: var(--shadow-card);
}

/* Floated, the legend sits inside the card as its heading row. */
.filters legend {
  float: left;
  grid-column: 1 / -1;
  width: 100%;
  margin-bottom: calc(-1 * var(--space-1));
  padding: 0;
  font-weight: 700;
}

.results {
  max-width: none;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-paper);
  box-shadow: var(--shadow-card);
  list-style: none;
}

.result {
  padding: var(--space-2) var(--space-3);
}

.result + .result {
  border-top: 1px solid var(--color-border);
}

.result p {
  margin-bottom: var(--space-1);
}

.result__title {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}

.result__meeting {
  font-size: var(--text-sm);
}

.pager {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: baseline;
  margin-top: var(--space-3);
}
</style>
