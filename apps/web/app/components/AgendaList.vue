<script setup lang="ts">
/** A document linked from an agenda item, such as a staff report. */
export interface AgendaDocument {
  id: string;
  label: string;
  href: string;
  /** The saved copy on this site, if one is kept. */
  copyHref?: string;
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
      <p v-if="item.matter" class="agenda-list__meta">
        Matter: {{ item.matter.title }}
      </p>
      <p v-if="item.description" class="agenda-list__meta">
        {{ item.description }}
      </p>
      <ul v-if="item.documents.length" class="agenda-list__documents">
        <li v-for="doc in item.documents" :key="doc.id">
          <ExternalDocumentLink
            :href="doc.href"
            :label="doc.label"
            :format="doc.format"
          />
          <template v-if="doc.copyHref">
            {{ " · " }}<SavedCopyLink :href="doc.copyHref" :label="doc.label" />
          </template>
        </li>
      </ul>
      <AgendaList v-if="item.children.length" :items="item.children" />
    </li>
  </ol>
</template>

<style scoped>
/* The agenda's own numbers are shown, so the list draws none. */
.agenda-list {
  max-width: var(--measure);
  padding-left: 0;
  list-style: none;
}

.agenda-list .agenda-list {
  margin-top: var(--space-1);
  padding-left: var(--space-3);
  border-left: 2px solid var(--color-paper-muted);
}

.agenda-list > li + li {
  margin-top: var(--space-2);
}

.agenda-list__title {
  margin-bottom: 0;
}

.agenda-list__number {
  display: inline-block;
  min-width: 3.5em;
  font-weight: 700;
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
