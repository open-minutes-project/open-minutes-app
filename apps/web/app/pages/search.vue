<script setup lang="ts">
const locale = useLocale();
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
  meeting: param("meeting"),
  from: param("from"),
  to: param("to"),
  type: param("type"),
  transcript: param("transcript"),
  sort: param("sort"),
}));

const [{ data: found }, { data: jurisdictions }] = await Promise.all([
  useFetch("/api/search", {
    query: computed(() => route.query),
    default: () => ({ total: 0, page: 1, pageSize: 20, results: [] }),
  }),
  useFetch("/api/search/bodies", { default: () => [] }),
]);

useHead({
  title: () => (q.value ? `Search: ${q.value}` : "Search"),
  meta: [{ name: "robots", content: "noindex" }],
});

// The canonical address drops the query, so a shared search would open empty.
const { siteUrl } = useRuntimeConfig().public;
useSeoMeta({
  ogUrl: () => {
    const used = Object.entries(form.value).filter(([, value]) => value);
    const query = new URLSearchParams(used).toString();
    return `${siteUrl}/search${query ? `?${query}` : ""}`;
  },
});

const documentTypes = Object.entries(artifactTypePlurals).filter(
  ([type]) => type !== "video" && type !== "audio",
);

const kindLabels: Record<string, string> = {
  meeting: "Meeting",
  agenda_item: "Agenda item",
};

/** Whether the search bar shows a filter to untick. */
const hasFilters = computed(
  () =>
    ["meeting", "body", "jurisdiction", "from", "to"].some((name) =>
      param(name),
    ) ||
    Boolean(artifactTypeLabels[param("type")]) ||
    ["yes", "no"].includes(param("transcript")),
);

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
  <div class="search-page">
    <div class="search-page__main">
      <template v-if="q">
        <h1 id="results-heading" class="search-page__title">
          {{
            found.total === 1
              ? "1 result"
              : `${found.total.toLocaleString(locale)} results`
          }}
          for <mark>“{{ q }}”</mark>
        </h1>
        <p v-if="found.total === 0" class="lede">
          Nothing matched. Try fewer words{{
            hasFilters ? ", or untick a filter in the search bar" : ""
          }}. Looking for a government?
          <NuxtLink :to="{ path: '/find', query: { q } }"
            >Find a place called “{{ q }}”</NuxtLink
          >.
        </p>
        <ol
          v-else
          class="results"
          aria-labelledby="results-heading"
          :start="(found.page - 1) * found.pageSize + 1"
        >
          <li v-for="r in found.results" :key="r.id" class="result">
            <p class="result__kind">
              {{
                r.artifactType
                  ? artifactTypeLabels[r.artifactType]
                  : kindLabels[r.kind]
              }}<span v-if="r.agendaNumber" class="text-muted"
                >{{ " " }}{{ r.agendaNumber }}</span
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
              <template v-if="r.kind !== 'meeting'">
                <NuxtLink :to="r.meetingPath">{{
                  r.meeting.displayTitle
                }}</NuxtLink
                >,
              </template>
              <template
                v-if="
                  r.meeting.bodyName &&
                  r.meeting.bodyName !== r.meeting.displayTitle
                "
                >{{ r.meeting.bodyName }},
              </template>
              <template v-if="r.meeting.placeName"
                >{{ r.meeting.placeName }},
              </template>
              {{
                formatMeetingDate(r.meeting.startAt, r.meeting.timeZone, locale)
              }}
              <template
                v-if="transcriptStatusDisplay(r.meeting.transcript, 'list')"
              >
                · <TranscriptStatusTag :status="r.meeting.transcript" />
              </template>
            </p>
          </li>
        </ol>

        <nav v-if="pageCount > 1" class="pager" aria-label="Result pages">
          <NuxtLink
            v-if="found.page > 1"
            :to="pageLink(found.page - 1)"
            rel="prev"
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
      <template v-else>
        <h1 class="search-page__title">Search the records</h1>
        <p class="lede">
          Type in the search bar above to find meetings, agenda items, minutes,
          agenda packets and transcripts by the words in them.
        </p>
        <p>
          Put words in double quotes to find them together, such as "Bull Run".
        </p>
      </template>
    </div>

    <!-- A plain GET form, so filters work without JavaScript. -->
    <form
      class="search-page__filters"
      action="/search"
      method="get"
      aria-labelledby="filters-heading"
    >
      <h2 id="filters-heading" class="search-page__filters-title">
        Filter results
      </h2>
      <input type="hidden" name="q" :value="form.q" />
      <input
        v-if="form.meeting"
        type="hidden"
        name="meeting"
        :value="form.meeting"
      />
      <div class="field">
        <label for="search-jurisdiction">Place</label>
        <select id="search-jurisdiction" name="jurisdiction">
          <option value="">Anywhere</option>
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
        <label for="search-body">Held by</label>
        <select id="search-body" name="body">
          <option value="">Anyone</option>
          <optgroup v-for="j in jurisdictions" :key="j.id" :label="j.name">
            <!-- The place comes first, so the closed list shows it. -->
            <option
              v-for="b in j.bodies"
              :key="b.id"
              :value="b.id"
              :selected="form.body === b.id"
            >
              {{ j.name }}: {{ b.name }}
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
        <label for="search-type">Show only</label>
        <select id="search-type" name="type">
          <option value="">All results</option>
          <option
            v-for="[type, label] in documentTypes"
            :key="type"
            :value="type"
            :selected="form.type === type"
          >
            {{ label }}
          </option>
        </select>
      </div>
      <div class="field">
        <label for="search-transcript">Transcript</label>
        <select id="search-transcript" name="transcript">
          <option value="">Any meeting</option>
          <option value="yes" :selected="form.transcript === 'yes'">
            Meetings with a transcript
          </option>
          <option value="no" :selected="form.transcript === 'no'">
            Meetings without one yet
          </option>
        </select>
      </div>
      <div class="field">
        <label for="search-sort">Sort by</label>
        <select id="search-sort" name="sort">
          <option value="">Best match</option>
          <option value="newest" :selected="form.sort === 'newest'">
            Newest meetings first
          </option>
        </select>
      </div>
      <button type="submit" class="button">Apply filters</button>
    </form>
  </div>
</template>

<style scoped>
.search-page {
  display: grid;
  gap: var(--space-5);
}

@media (min-width: 60rem) {
  .search-page {
    grid-template-columns: minmax(0, 1fr) 19rem;
    align-items: start;
  }
}

.search-page__title {
  margin-bottom: var(--space-3);
}

.search-page__filters {
  display: grid;
  gap: var(--space-2);
  padding: 1.25rem;
  border: var(--border-strong);
  border-radius: var(--radius-lg);
}

.search-page__filters-title {
  margin: 0;
  font-size: var(--text-lg);
}

.field label {
  display: block;
  margin-bottom: 0.25rem;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  font-weight: var(--weight-label);
}

.field select,
.field input {
  width: 100%;
}

.results {
  max-width: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--color-border);
  list-style: none;
}

.result {
  padding: 1.25rem 0;
  border-bottom: 1px solid var(--color-border);
}

.result p {
  margin-bottom: var(--space-1);
}

.result__title {
  margin: 0.375rem 0 0.25rem;
  font-size: var(--text-base);
  font-weight: var(--weight-strong);
  line-height: 1.4;
}

.result__kind,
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
