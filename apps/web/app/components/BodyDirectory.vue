<script setup lang="ts">
import { bodyDisplay } from "~/utils/body-display";

import {
  findParams,
  findPath,
  type FindQuery,
} from "../../shared/utils/find-query.ts";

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

const props = defineProps<{ filters: FindQuery }>();
const locale = useLocale();

const { data: directory, error } = await useFetch<DirectoryPage>(
  "/api/bodies",
  {
    query: findParams(props.filters),
    default: () => ({ total: 0, page: 1, pageSize: 25, rows: [] }),
  },
);
if (import.meta.server && error.value) {
  setResponseStatus(503);
  useResponseHeader("cache-control").value = "no-store";
}

const columns = [
  { key: "name", label: "Name" },
  { key: "classification", label: "Type" },
  { key: "jurisdiction", label: "Place" },
  { key: "parent", label: "Parent body" },
];

const filtered = computed(() =>
  Boolean(
    props.filters.query ||
    props.filters.state ||
    props.filters.kind ||
    props.filters.includeDissolved,
  ),
);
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
 * @returns The path of that page.
 */
function pageLink(target: number): string {
  return findPath({ ...props.filters, page: target });
}
</script>

<template>
  <p v-if="error" role="alert">
    We couldn’t load the public bodies. Try again.
  </p>
  <template v-else>
    <p class="directory__count" role="status">
      Showing {{ directory.rows.length }} of
      {{ directory.total.toLocaleString(locale) }}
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
        <span
          v-if="row.isSoleBody"
          class="text-muted directory__official-name"
          >{{ row.name }}</span
        >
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
      Page {{ directory.page }} is past the last page of results. This search
      has {{ pageCount }} {{ pageCount === 1 ? "page" : "pages" }}. Use Previous
      page to return to {{ pageCount === 1 ? "page 1" : `page ${pageCount}` }}.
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
        >Page {{ directory.page }} is past the last page ({{
          pageCount
        }}).</span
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
  </template>
</template>

<style scoped>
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
</style>
