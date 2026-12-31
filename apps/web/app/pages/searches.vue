<script setup lang="ts">
const route = useRoute();
const locale = useLocale();
const { data, error: failed } = await useFetch("/api/searches");
if (!data.value) throw createError(pageError(failed.value));

useHead({
  title: "Your saved searches",
  meta: [{ name: "robots", content: "noindex" }],
});

type Saved = NonNullable<typeof data.value>["searches"][number];

/**
 * A saved search's filters in words.
 * @param search The search.
 * @returns Such as "In City Council, City of Portland · Only agendas".
 */
function filtersOf(search: Saved): string {
  const { body, jurisdiction } = search;
  const records = recordFilters(
    (name) =>
      ({ type: search.artifactType, transcript: search.transcript })[name] ??
      "",
    locale,
  );
  const words = [
    body?.name &&
      `in ${body.name}${body.placeName ? `, ${body.placeName}` : ""}`,
    jurisdiction?.name && `in ${jurisdiction.name}`,
    ...records.map((f) => `${f.kind} ${f.label}`),
  ].filter(Boolean) as string[];
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" · ");
}

/**
 * Names what a saved search was limited to, if that no longer exists.
 * @param search The search.
 * @returns Such as "public body", or null when nothing is missing.
 */
function missingFrom(search: Saved): string | null {
  if (search.body && !search.body.name) return "public body";
  if (search.jurisdiction && !search.jurisdiction.name) return "place";
  return null;
}

const rows = computed(() =>
  (data.value?.searches ?? []).map((search) =>
    Object.assign(
      {
        filters: filtersOf(search),
        missing: missingFrom(search),
        newPath: `${search.path}&found=week`,
      },
      search,
    ),
  ),
);
const counts = useNewCounts(() =>
  rows.value.filter((row) => !row.missing).map((row) => row.id),
);

/**
 * What a search found this week, in words.
 * @param id The saved search.
 * @returns Such as "3 new this week"; without a count, words for a link that
 *   works all the same.
 */
function newWords(id: string): string {
  const found = counts.value[id];
  if (!found) return "See what's new this week";
  const n = found.count.toLocaleString(locale);
  return `${n}${found.more ? "+" : ""} new this week`;
}
</script>

<template>
  <template v-if="data">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: 'Your account', to: '/account' },
        { label: 'Your saved searches' },
      ]"
    />
    <PageHeading title="Your saved searches">
      <p>
        New means that we found the record in the last 7 days. It can be from an
        older meeting. Other visitors can't see this list.
      </p>
    </PageHeading>

    <StatusNotice v-if="route.query.removed" title="Search removed" />
    <StatusNotice
      v-if="route.query.error === 'full'"
      title="Your saved searches are full"
    >
      <p>
        An account can have up to {{ data.max }}. Remove one to make room for
        another.
      </p>
    </StatusNotice>
    <StatusNotice
      v-if="route.query.error === 'limit'"
      title="Too many changes at once"
    >
      <p>That last change wasn't saved. Wait an hour and try again.</p>
    </StatusNotice>

    <template v-if="!rows.length">
      <p>
        You have no saved searches yet. To add one, search for something and
        choose "Save this search" above the results.
      </p>
      <p>
        <NuxtLink to="/search" class="button">Search the records</NuxtLink>
      </p>
    </template>
    <RowList v-else :rows="rows" row-key="id" label="Your saved searches">
      <template #name="{ row }">
        <div class="saved__top">
          <NuxtLink v-if="!row.missing" :to="row.path">{{
            row.query
          }}</NuxtLink>
          <span v-else>{{ row.query }}</span>
          <form action="/searches/remove" method="post">
            <input type="hidden" name="id" :value="row.id" />
            <button type="submit" class="button button--secondary">
              <span
                >Remove<span class="visually-hidden">
                  {{ row.query
                  }}{{ row.filters ? `, ${row.filters}` : "" }}</span
                ></span
              >
            </button>
          </form>
        </div>
      </template>
      <template #facts="{ row }">
        <p v-if="row.filters">{{ row.filters }}</p>
        <p v-if="row.missing">
          The {{ row.missing }} this search was limited to is no longer on this
          site, so it can't find anything.
        </p>
        <p v-else-if="counts[row.id]?.count === 0">Nothing new this week</p>
        <p v-else>
          <NuxtLink :to="row.newPath"
            >{{ newWords(row.id)
            }}<span class="visually-hidden">
              for {{ row.query }}</span
            ></NuxtLink
          >
        </p>
      </template>
    </RowList>
  </template>
</template>

<style scoped>
.saved__top {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  justify-content: space-between;
}

.saved__top > :first-child {
  min-width: 0;
}

.saved__top form {
  flex: none;
  margin: 0;
}

.row-list p {
  margin: 0;
}
</style>
