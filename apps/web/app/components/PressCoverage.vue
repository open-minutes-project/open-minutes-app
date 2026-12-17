<script setup lang="ts">
const locale = useLocale();
/** One news article, as the press API returns it. */
export interface PressCoverageEntry {
  id: string;
  url: string;
  headline: string;
  outlet: string;
  author: string | null;
  publishedOn: string;
  archiveUrl: string | null;
  /** Whether link checks found the article gone from the publisher's site. */
  broken: boolean;
  /** On a meeting page, the agenda items it's linked to. */
  agendaItems: { id: string; number: string | null; title: string }[];
}

const props = defineProps<{
  /** The meeting, body or person whose coverage to show. */
  about?: string;
  /** Articles to show instead of fetching them, as on the design system page. */
  items?: PressCoverageEntry[];
}>();

const { data: fetched } = await useFetch<PressCoverageEntry[]>(
  () => `/api/press/${props.about}`,
  { default: () => [], immediate: Boolean(props.about) && !props.items },
);

const entries = computed(() => props.items ?? fetched.value);
const headingId = useId();
</script>

<template>
  <!-- News coverage isn't an official record: kept apart, and labelled so. -->
  <aside
    v-if="entries.length > 0"
    class="press"
    :aria-labelledby="headingId"
    data-testid="press-coverage"
  >
    <h2 :id="headingId" class="press__heading">In the news</h2>
    <p class="press__note">
      Reporting by news outlets, not official records. Links go to each
      publisher's site.
    </p>
    <ul class="press__list">
      <li v-for="item in entries" :key="item.id" class="press__item">
        <!-- Once the publisher's link breaks, the archived copy takes its place. -->
        <a
          :href="item.broken && item.archiveUrl ? item.archiveUrl : item.url"
          rel="external noopener"
          class="press__headline"
          >{{ item.headline }}</a
        >
        <template v-if="item.broken">
          {{ " " }}<AppTag tone="red">Link broken</AppTag>
        </template>
        <p class="press__meta">
          {{ item.outlet
          }}<template v-if="item.author">, {{ item.author }}</template>,
          <time :datetime="item.publishedOn">{{
            formatDate(item.publishedOn, locale)
          }}</time>
          <template v-if="item.archiveUrl && !item.broken">
            ·
            <a :href="item.archiveUrl" rel="external noopener"
              >Archived copy<span class="visually-hidden">
                of “{{ item.headline }}”</span
              ></a
            >
          </template>
        </p>
        <p v-if="item.agendaItems.length" class="press__about">
          About
          <template
            v-for="(agendaItem, index) in item.agendaItems"
            :key="agendaItem.id"
            ><template v-if="index > 0">, </template
            ><a :href="`#${agendaItem.id}`"
              >{{ agendaItem.number ? `${agendaItem.number}. ` : ""
              }}{{ agendaItem.title }}</a
            ></template
          >
        </p>
      </li>
    </ul>
  </aside>
</template>

<style scoped>
.press {
  max-width: 48rem;
  margin-block: var(--space-6) var(--space-4);
  padding: var(--space-2) var(--space-3);
  border: var(--border-strong);
  border-radius: var(--radius);
  background: var(--color-paper);
  box-shadow: var(--shadow-card);
}

.press__heading {
  margin-top: 0;
  font-size: var(--text-lg);
}

.press__note,
.press__meta,
.press__about {
  margin-bottom: 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.press__note {
  margin-bottom: var(--space-2);
}

.press__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.press__item + .press__item {
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid var(--color-border);
}

.press__headline {
  font-weight: var(--weight-strong);
}
</style>
