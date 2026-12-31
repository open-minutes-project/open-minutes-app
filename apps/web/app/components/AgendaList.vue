<script setup lang="ts">
import type { DocumentLinks } from "~/utils/document-links";

/** A document linked from an agenda item, such as a staff report. */
export interface AgendaDocument {
  id: string;
  /** Its title. One that repeats the item's title isn't shown. */
  title: string | null;
  /** What to call it otherwise, such as "Attachment". */
  type: string;
  links: DocumentLinks;
}

/** One agenda entry. Sections hold their entries in `children`. */
export interface AgendaEntry {
  id: string;
  number: string | null;
  title: string;
  description: string | null;
  /** The body acting on it in a joint session. */
  body: { name: string; path: string } | null;
  matter: { title: string } | null;
  documents: AgendaDocument[];
  /**
   * Where the item's discussion starts in a transcript, only when the source
   * gave the time or a person verified it.
   */
  start?: {
    /** A link that selects the transcript and lands on the paragraph. */
    href: string;
    /** The stored offset, such as "3:13:29". */
    label: string;
    artifactId: string;
    /** The paragraph's element ID. */
    anchor: string;
  } | null;
  children: AgendaEntry[];
}

const props = defineProps<{
  items: AgendaEntry[];
  /** For sections: the site the whole agenda's documents share, if any. */
  site?: string | null;
  /** Whether to offer to report a document's wrong link. */
  reportable?: boolean;
}>();

/**
 * Every document link in some entries and the entries inside them.
 * @param items The entries.
 * @returns The links to follow.
 */
function documentLinksIn(items: AgendaEntry[]): string[] {
  return items.flatMap((item) => [
    ...item.documents.map((doc) => doc.links.href),
    ...documentLinksIn(item.children),
  ]);
}

const nested = computed(() => props.site !== undefined);
const shared = computed(() =>
  nested.value ? props.site : sharedSite(documentLinksIn(props.items)),
);

/**
 * Whether an entry stands out as a section. Some agendas come without their
 * nesting, so an item such as "IV.A" is told apart by its number.
 * @param item The agenda entry.
 * @returns True for sections, and items on their own.
 */
function standsOut(item: AgendaEntry): boolean {
  return (
    !nested.value &&
    (item.children.length > 0 || !/\w\.\w/u.test(item.number ?? ""))
  );
}

/**
 * How a document is named: by its title, unless that repeats the item's.
 * @param item The agenda entry.
 * @param doc Its document.
 * @returns The link's text, and what to read out after it.
 */
function named(item: AgendaEntry, doc: AgendaDocument) {
  return doc.title && !repeatsTitle(item.title, doc.title)
    ? { label: doc.title }
    : { label: doc.type, about: item.title };
}
</script>

<template>
  <p v-if="!nested && shared" class="agenda-list__site">
    Documents are on {{ shared }}.
  </p>
  <ol class="agenda-list">
    <!-- Each item's ID is its anchor, so an item can be linked directly. -->
    <li v-for="item in items" :id="item.id" :key="item.id">
      <!-- The number has its own column, so titles line up beside it. -->
      <p
        class="agenda-list__title"
        :class="{ 'agenda-list__title--section': standsOut(item) }"
      >
        <span v-if="item.number" class="agenda-list__number"
          >{{ item.number }}<span class="visually-hidden">: </span></span
        ><span class="agenda-list__name"
          ><BreakableText :text="item.title" />{{ " " }}
          <template v-if="item.body">
            <span class="text-muted"> ({{ item.body.name }})</span>
          </template></span
        >
      </p>
      <p v-if="item.start" class="agenda-list__meta">
        <a
          :href="item.start.href"
          class="agenda-list__start"
          data-transcript-link
          :data-artifact="item.start.artifactId"
          :data-anchor="item.start.anchor"
          >Read the transcript from {{ item.start.label
          }}<span class="visually-hidden">, for {{ item.title }}</span></a
        >
      </p>
      <p
        v-if="item.matter && !repeatsTitle(item.title, item.matter.title)"
        class="agenda-list__meta"
      >
        Topic: {{ item.matter.title }}
      </p>
      <template
        v-if="item.description && !repeatsTitle(item.title, item.description)"
      >
        <!-- The whole text is in the summary, cut short by CSS while closed,
             so it opens without JavaScript and stays in the page. -->
        <details
          v-if="foldsDescription(item.description)"
          class="agenda-list__meta agenda-list__fold"
        >
          <summary>
            <span class="agenda-list__folded"
              ><BreakableText :text="item.description"
            /></span>
            <span class="agenda-list__toggle" aria-hidden="true"></span>
          </summary>
        </details>
        <p v-else class="agenda-list__meta">
          <BreakableText :text="item.description" />
        </p>
      </template>
      <ul
        v-if="item.documents.length"
        class="record-list agenda-list__documents"
        role="list"
      >
        <li v-for="doc in item.documents" :key="doc.id">
          <DocumentLinks
            :links="doc.links"
            v-bind="named(item, doc)"
            :site-named="Boolean(shared)"
          />
          <template v-if="reportable">
            {{ " · " }}<WrongLink :record="doc.id" v-bind="named(item, doc)" />
          </template>
        </li>
      </ul>
      <AgendaList
        v-if="item.children.length"
        :items="item.children"
        :site="shared ?? null"
        :reportable="reportable"
      />
    </li>
  </ol>
</template>

<style scoped>
/* Tall enough to tap beside a folded notice (WCAG 2.2, target size). */
.agenda-list__start {
  display: inline-block;
  padding-block: 0.125rem;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}

.agenda-list__site {
  margin-bottom: var(--space-1);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

/* The top-level agenda is a card; each item is a row in it. The agenda's own
   numbers are shown, so the list draws none: they share one column, as wide
   as the widest, and everything else lines up in the next. */
.agenda-list {
  display: grid;
  grid-template-columns: fit-content(8em) minmax(0, 1fr);
  max-width: none;
  padding-left: 0;
  border: var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--color-paper);
  box-shadow: var(--shadow-card);
  list-style: none;
}

.agenda-list > li {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  padding: 0.75rem var(--space-3);
}

.agenda-list > li + li {
  border-top: 1px solid var(--color-border);
}

.agenda-list .agenda-list {
  margin: var(--space-1) 0 0;
  padding-left: var(--space-2);
  border: 0;
  border-left: 2px solid var(--color-rule);
  border-radius: 0;
  box-shadow: none;
}

.agenda-list .agenda-list > li {
  padding: var(--space-1) 0 0;
}

.agenda-list .agenda-list > li + li {
  border-top: 0;
}

.agenda-list > li > * {
  grid-column: 2;
}

.agenda-list > li > .agenda-list {
  grid-column: 1 / -1;
}

.agenda-list > li > .agenda-list__title {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  margin-bottom: 0;
}

.agenda-list__name {
  grid-column: 2;
}

/* Lines stay short enough to read where the list has the whole page. */
.agenda-list__name,
.agenda-list__meta {
  max-width: 44rem;
}

/* An item linked to lands below the meeting's view links. */
.agenda-list li {
  scroll-margin-top: calc(var(--views-bar, 0rem) + var(--space-2));
}

/* Sections stand out from the items inside them. */
.agenda-list__title--section {
  font-weight: var(--weight-strong);
}

/* An item linked from search lands highlighted. */
.agenda-list li:target {
  background: var(--color-highlight-tint);
}

.agenda-list__number {
  padding-right: 0.75em;
  font-weight: var(--weight-strong);
}

.agenda-list__meta {
  margin-bottom: 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.agenda-list__fold summary {
  list-style: none;
  cursor: pointer;
}

.agenda-list__fold summary::-webkit-details-marker {
  display: none;
}

.agenda-list__fold:not([open]) .agenda-list__folded {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.agenda-list__toggle {
  color: var(--color-ink);
  text-decoration: underline;
}

.agenda-list__toggle::before {
  content: "Show more";
}

.agenda-list__fold[open] .agenda-list__toggle::before {
  content: "Show less";
}

@media print {
  .agenda-list__fold:not([open]) .agenda-list__folded {
    display: inline;
  }

  .agenda-list__toggle {
    display: none;
  }
}

.agenda-list__documents {
  margin-top: var(--space-1);
  font-size: var(--text-sm);
}

/* Keeps short links far enough apart to tap (WCAG 2.2, target size). */
.agenda-list__documents > li + li {
  margin-top: 0.25rem;
}
</style>
