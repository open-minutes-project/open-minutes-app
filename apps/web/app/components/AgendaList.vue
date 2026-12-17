<script setup lang="ts">
import type { DocumentLinks } from "~/utils/document-links";

/** A document linked from an agenda item, such as a staff report. */
export interface AgendaDocument {
  id: string;
  label: string;
  links: DocumentLinks;
  format?: string;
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

defineProps<{ items: AgendaEntry[] }>();
</script>

<template>
  <ol class="agenda-list">
    <!-- Each item's ID is its anchor, so an item can be linked directly. -->
    <li v-for="item in items" :id="item.id" :key="item.id">
      <p class="agenda-list__title">
        <span v-if="item.number" class="agenda-list__number"
          >{{ item.number }}<span class="visually-hidden">:</span></span
        >
        {{ item.title }}
        <template v-if="item.body">
          {{ " " }}<AppTag tone="blue">{{ item.body.name }}</AppTag>
        </template>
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
      <p v-if="item.matter" class="agenda-list__meta">
        Topic: {{ item.matter.title }}
      </p>
      <p v-if="item.description" class="agenda-list__meta">
        {{ item.description }}
      </p>
      <ul v-if="item.documents.length" class="agenda-list__documents">
        <li v-for="doc in item.documents" :key="doc.id">
          <DocumentLinks
            :links="doc.links"
            :label="doc.label"
            :format="doc.format"
          />
        </li>
      </ul>
      <AgendaList v-if="item.children.length" :items="item.children" />
    </li>
  </ol>
</template>

<style scoped>
.agenda-list__start {
  font-variant-numeric: tabular-nums;
}

/* The agenda's own numbers are shown, so the list draws none. */
/* The top-level agenda is a card; each item is a row in it. */
.agenda-list {
  max-width: none;
  padding-left: 0;
  border: var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--color-paper);
  box-shadow: var(--shadow-card);
  list-style: none;
}

.agenda-list > li {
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

.agenda-list__title {
  margin-bottom: 0;
}

/* Sections stand out from the items inside them. */
.agenda-list > li > .agenda-list__title {
  font-weight: var(--weight-strong);
}

.agenda-list .agenda-list > li > .agenda-list__title {
  font-weight: 400;
}

/* An item linked from search lands highlighted. */
.agenda-list li:target {
  background: var(--color-highlight-tint);
}

.agenda-list__number {
  display: inline-block;
  min-width: 3.5em;
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-strong);
}

.agenda-list__meta {
  margin-bottom: 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.agenda-list__documents {
  margin-top: var(--space-1);
  font-size: var(--text-sm);
}
</style>
