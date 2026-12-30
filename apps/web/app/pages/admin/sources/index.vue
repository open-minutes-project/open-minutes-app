<script setup lang="ts">
import {
  parseSourceQuery,
  sourceHealths,
  sourceQueryParams,
} from "../../../../shared/utils/source-query.ts";

const adminTime = useAdminTime();
const locale = useLocale();
const route = useRoute();
const filters = computed(() => parseSourceQuery(route.query));
const query = computed(() => sourceQueryParams(filters.value));

const { data: list } = await useFetch("/api/admin/sources", {
  key: "admin-sources",
  query,
  default: () => ({
    rows: [],
    total: 0,
    page: 1,
    pageSize: 50,
    plugins: [],
    places: [],
    counts: { failing: 0, alert: 0, off: 0 },
  }),
});

useHead({
  title: "Sources",
  meta: [{ name: "robots", content: "noindex" }],
});

const columns = [
  { key: "name", label: "Source" },
  { key: "places", label: "Place" },
  { key: "pluginId", label: "Plugin" },
  { key: "health", label: "Health" },
  { key: "lastSuccessAt", label: "Last successful import" },
  { key: "coverage", label: "Coverage" },
  { key: "backfill", label: "Backfill" },
];

const rows = computed(() =>
  list.value.rows.map((s) => ({
    ...s,
    path: `/admin/sources/${s.id}`,
    places: s.places.map((p) => p.name).join(", "),
    health: "",
  })),
);

const filtered = computed(() =>
  Boolean(
    filters.value.q ||
    filters.value.plugin ||
    filters.value.place ||
    filters.value.health,
  ),
);
const pageCount = computed(() =>
  list.value.total > 0 ? Math.ceil(list.value.total / list.value.pageSize) : 0,
);

/**
 * The list on another page, keeping the current filters.
 * @param target The 1-based page number.
 * @returns A route location for that page.
 */
function pageLink(target: number) {
  return {
    path: "/admin/sources",
    query: sourceQueryParams({ ...filters.value, page: target }),
  };
}

/**
 * A meeting's year, for a coverage range.
 * @param instant UTC ISO 8601.
 * @returns Such as "2019".
 */
function year(instant: string): string {
  return new Intl.DateTimeFormat(locale, { year: "numeric" }).format(
    new Date(instant),
  );
}

const alertLabels = {
  failing: "Failing",
  empty: "Lists nothing",
};
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Sources' }]"
  />
  <PageHeading title="Sources">
    <p data-testid="source-counts">
      {{ list.counts.failing }} failed on their last run,
      {{ list.counts.alert }} with an alert open and
      {{ list.counts.off }} turned off.
    </p>
  </PageHeading>

  <p>
    <NuxtLink to="/admin/sources/new" class="button">Add a source</NuxtLink>
  </p>

  <h2 id="sources-heading">Find a source</h2>
  <!-- A plain GET form, so filtering works without JavaScript. -->
  <form
    class="source-filters"
    action="/admin/sources"
    method="get"
    aria-labelledby="sources-heading"
    data-testid="source-filters"
  >
    <div class="field">
      <label for="source-q">Name</label>
      <input
        id="source-q"
        name="q"
        type="search"
        :value="filters.q"
        maxlength="100"
      />
    </div>
    <div class="field">
      <label for="source-place">Place</label>
      <select id="source-place" name="place">
        <option value="">Every place</option>
        <option
          v-for="place in list.places"
          :key="place.id"
          :value="place.id"
          :selected="filters.place === place.id"
        >
          {{ place.name }}
        </option>
      </select>
    </div>
    <div class="field">
      <label for="source-plugin">Plugin</label>
      <select id="source-plugin" name="plugin">
        <option value="">Every plugin</option>
        <option
          v-for="plugin in list.plugins"
          :key="plugin"
          :value="plugin"
          :selected="filters.plugin === plugin"
        >
          {{ plugin }}
        </option>
      </select>
    </div>
    <div class="field">
      <label for="source-health">Health</label>
      <select id="source-health" name="health">
        <option value="">Any</option>
        <option
          v-for="[value, label] in sourceHealths"
          :key="value"
          :value="value"
          :selected="filters.health === value"
        >
          {{ label }}
        </option>
      </select>
    </div>
    <button type="submit" class="button">Apply filters</button>
  </form>
  <p data-testid="source-total">
    {{ list.total }} {{ list.total === 1 ? "source" : "sources"
    }}{{
      filtered
        ? (list.total === 1 ? " matches" : " match") + " these filters"
        : ""
    }}.
    <NuxtLink v-if="filtered" to="/admin/sources">Clear filters</NuxtLink>
  </p>

  <DataTable
    v-if="rows.length"
    caption="Sources, failing first"
    :columns="columns"
    :rows="rows"
    row-key="id"
    row-header="name"
    data-testid="source-list"
  >
    <template #cell-name="{ row }">
      <NuxtLink :to="row.path">{{ row.name }}</NuxtLink>
      <template v-if="!row.enabled"> {{ " " }}<AppTag>Off</AppTag> </template>
    </template>
    <template #cell-places="{ row }">
      {{ row.places || "No bodies mapped" }}
    </template>
    <template #cell-health="{ row }">
      <AppTag v-if="row.alert" tone="red">{{
        alertLabels[row.alert.kind]
      }}</AppTag>
      <template v-if="row.lastRun">
        {{ " " }}<ImportStatusTag :status="row.lastRun.status" />
        {{ adminTime(row.lastRun.startedAt) }}
      </template>
      <template v-else>Not run yet</template>
    </template>
    <template #cell-lastSuccessAt="{ row }">
      {{ row.lastSuccessAt ? adminTime(row.lastSuccessAt) : "Never" }}
    </template>
    <template #cell-coverage="{ row }">
      <template v-if="row.coverage">
        {{ year(row.coverage.earliest) }} to {{ year(row.coverage.latest) }},
        {{ row.coverage.meetings.toLocaleString(locale) }}
        {{ row.coverage.meetings === 1 ? "meeting" : "meetings" }}
      </template>
      <template v-else>No meetings yet</template>
    </template>
    <template #cell-backfill="{ row }">
      <template v-if="row.backfill">
        {{ Math.round(row.backfill.progress * 100) }}% done{{
          row.backfill.status === "paused" ? ", paused" : ""
        }}
      </template>
      <template v-else>None</template>
    </template>
  </DataTable>
  <p v-else-if="filtered">No sources match these filters.</p>
  <p v-else>No sources are configured yet.</p>

  <nav
    v-if="pageCount > 1"
    class="pager"
    aria-label="Source pages"
    data-testid="source-pager"
  >
    <NuxtLink
      v-if="list.page > 1"
      :to="pageLink(Math.min(list.page - 1, pageCount))"
      rel="prev"
      >Previous page</NuxtLink
    >
    <span v-else class="pager__disabled" aria-disabled="true"
      >Previous page</span
    >
    <span>Page {{ list.page }} of {{ pageCount }}</span>
    <NuxtLink
      v-if="list.page < pageCount"
      :to="pageLink(list.page + 1)"
      rel="next"
      >Next page</NuxtLink
    >
    <span v-else class="pager__disabled" aria-disabled="true">Next page</span>
  </nav>
</template>

<style scoped>
.source-filters {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  align-items: flex-end;
  margin-bottom: var(--space-3);
}

.source-filters .field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-width: 100%;
}

.source-filters label {
  font-weight: var(--weight-label);
}

.pager {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: baseline;
  margin-top: var(--space-3);
}

.pager__disabled {
  color: var(--color-ink-muted);
}
</style>
