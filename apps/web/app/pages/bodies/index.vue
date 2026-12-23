<script setup lang="ts">
import { bodyDisplay } from "~/utils/body-display";

import { parseBodyDirectoryQuery } from "../../../shared/utils/body-directory-query.ts";

type DirectoryRow = {
  id: string;
  name: string;
  classification: string;
  dissolutionDate: string | null;
  isSoleBody: boolean;
  path: string;
  jurisdiction: { id: string; name: string; path: string };
  parent: { id: string; name: string; path: string } | null;
} & Record<string, unknown>;

interface DirectoryPage {
  total: number;
  page: number;
  pageSize: number;
  rows: DirectoryRow[];
}

const route = useRoute();

const filters = computed(() => parseBodyDirectoryQuery(route.query));
const q = computed(() => filters.value.query);
const includeDissolved = computed(() => filters.value.includeDissolved);
const query = computed(() => ({
  ...(filters.value.query ? { q: filters.value.query } : {}),
  ...(filters.value.includeDissolved ? { dissolved: "1" } : {}),
  ...(filters.value.page > 1 ? { page: String(filters.value.page) } : {}),
}));

const { data: directory } = await useFetch<DirectoryPage>("/api/bodies", {
  query,
  default: () => ({ total: 0, page: 1, pageSize: 25, rows: [] }),
});

useHead({ title: "Public bodies" });

const description =
  "Browse every public body tracked here by name, place and type, from city councils and county boards to school boards, commissions and committees.";
useSeoMeta({ description, ogDescription: description });

const columns = [
  { key: "name", label: "Name" },
  { key: "classification", label: "Type" },
  { key: "jurisdiction", label: "Place" },
  { key: "parent", label: "Parent body" },
];

const filtered = computed(() => Boolean(q.value || includeDissolved.value));
const pageCount = computed(() =>
  directory.value.total > 0
    ? Math.ceil(directory.value.total / directory.value.pageSize)
    : 0,
);
const pastLastPage = computed(
  () => pageCount.value > 0 && directory.value.page > pageCount.value,
);
const previousPage = computed(() =>
  pastLastPage.value ? pageCount.value : directory.value.page - 1,
);

/**
 * The directory on another page, keeping the current filters.
 * @param target The 1-based page number.
 * @returns A route location for that page.
 */
function pageLink(target: number) {
  const next: Record<string, string> = {};
  if (q.value) next.q = q.value;
  if (includeDissolved.value) next.dissolved = "1";
  if (target > 1) next.page = String(target);
  return { path: "/bodies", query: next };
}
</script>

<template>
  <AppBreadcrumbs :items="[{ label: 'Home', to: '/' }, { label: 'Bodies' }]" />
  <PageHeading title="Public bodies">
    <p>
      Every public body listed here, in one alphabetical list. Search by body
      name, place or area to find the one you need.
      <NuxtLink :to="{ path: '/find', query: { q } }"
        >Find a place or request tracking</NuxtLink
      >.
    </p>
  </PageHeading>

  <!-- A plain GET form, so the directory works without JavaScript. -->
  <form class="finder" action="/bodies" method="get">
    <div class="finder__field">
      <label for="body-directory-search">Name or place</label>
      <input
        id="body-directory-search"
        name="q"
        type="search"
        :value="q"
        maxlength="200"
        autocomplete="off"
      />
    </div>
    <div class="finder__check">
      <label for="body-directory-dissolved">
        <input
          id="body-directory-dissolved"
          name="dissolved"
          type="checkbox"
          value="1"
          :checked="includeDissolved"
        />
        Include dissolved bodies
      </label>
    </div>
    <div class="finder__actions">
      <button type="submit" class="button">Show</button>
      <NuxtLink to="/bodies" class="button button--secondary"
        >Clear filters</NuxtLink
      >
    </div>
  </form>

  <p class="directory__count" role="status">
    Showing {{ directory.rows.length }} of {{ directory.total }}
    {{ directory.total === 1 ? "body" : "bodies" }}.
  </p>

  <DataTable
    v-if="directory.rows.length"
    :caption="filtered ? 'Matching public bodies' : 'All public bodies'"
    :columns="columns"
    :rows="directory.rows"
    row-key="id"
    row-header="name"
  >
    <template #cell-name="{ row }">
      <NuxtLink :to="row.path">{{ bodyDisplay(row).name }}</NuxtLink>
      <span v-if="row.isSoleBody" class="text-muted directory__official-name">{{
        row.name
      }}</span>
      <template v-if="row.dissolutionDate">
        {{ " " }}<AppTag>Dissolved</AppTag>
      </template>
    </template>
    <template #cell-classification="{ row }">
      {{ bodyKindLabels[row.classification] ?? row.classification }}
    </template>
    <template #cell-jurisdiction="{ row }">
      <NuxtLink :to="row.jurisdiction.path">{{
        row.jurisdiction.name
      }}</NuxtLink>
    </template>
    <template #cell-parent="{ row }">
      <NuxtLink v-if="row.parent" :to="row.parent.path">{{
        row.parent.name
      }}</NuxtLink>
    </template>
  </DataTable>
  <p v-else-if="pastLastPage" class="empty-state">
    Page {{ directory.page }} is past the last page of results. This search has
    {{ pageCount }} {{ pageCount === 1 ? "page" : "pages" }}. Use Previous page
    to return to {{ pageCount === 1 ? "page 1" : `page ${pageCount}` }}.
  </p>
  <p v-else class="empty-state">
    No bodies match. Try fewer or different words, check the spelling, or
    include dissolved bodies if you are looking for an older body.
  </p>

  <nav
    v-if="directory.total > 0"
    class="pager"
    aria-label="Body directory pages"
  >
    <NuxtLink v-if="previousPage >= 1" :to="pageLink(previousPage)" rel="prev"
      >Previous page</NuxtLink
    >
    <span v-else class="pager__disabled" aria-disabled="true"
      >Previous page</span
    >
    <span v-if="pastLastPage"
      >Page {{ directory.page }} is past the last page ({{ pageCount }}).</span
    >
    <span v-else>Page {{ directory.page }} of {{ pageCount }}</span>
    <NuxtLink
      v-if="directory.page < pageCount"
      :to="pageLink(directory.page + 1)"
      rel="next"
      >Next page</NuxtLink
    >
    <span v-else class="pager__disabled" aria-disabled="true">Next page</span>
  </nav>

  <aside class="places-entry" aria-labelledby="places-entry-title">
    <h2 id="places-entry-title">Places are another way in</h2>
    <p>
      If you already know the city, county or district you are looking for,
      <NuxtLink to="/jurisdictions">Browse places</NuxtLink> to see every public
      body that meets there.
    </p>
  </aside>
</template>

<style scoped>
.finder {
  --finder-field-basis: 18rem;
}

.finder__check {
  display: flex;
  align-items: center;
  min-height: 2.25rem;
}

.finder__check label {
  display: inline-flex;
  gap: var(--space-1);
  align-items: center;
  font-size: var(--text-sm);
  cursor: pointer;
}

.finder__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.directory__count {
  font-size: var(--text-sm);
}

.directory__official-name {
  display: block;
  margin-top: 0.125rem;
  color: var(--color-ink-muted);
  font-size: var(--text-xs);
  font-weight: 400;
  line-height: 1.4;
}

.empty-state {
  margin-bottom: var(--space-3);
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

.places-entry {
  margin-top: var(--space-5);
  padding-top: var(--space-3);
  border-top: var(--border-strong);
}

.places-entry h2 {
  margin-top: 0;
  font-size: var(--text-lg);
}
</style>
