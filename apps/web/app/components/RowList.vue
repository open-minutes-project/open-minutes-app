<script setup lang="ts" generic="Row extends object">
/**
 * A list for a name and one or two facts, with hairline rules and no card.
 * Use `DataTable` for three or more columns that people compare, and
 * `DetailList` for the facts of one record.
 */
defineProps<{
  rows: Row[];
  /** Field that uniquely identifies a row. */
  rowKey: keyof Row & string;
  /** Names the list for screen readers, when no heading does. */
  label?: string;
}>();
</script>

<template>
  <ul class="row-list" role="list" :aria-label="label">
    <li v-for="row in rows" :key="String(row[rowKey])" class="row-list__row">
      <div class="row-list__name"><slot name="name" :row="row" /></div>
      <div v-if="$slots.facts" class="row-list__facts">
        <slot name="facts" :row="row" />
      </div>
    </li>
  </ul>
</template>

<style scoped>
.row-list {
  max-width: none;
  margin-bottom: var(--space-4);
  padding: 0;
  border-top: 1px solid var(--color-border);
  list-style: none;
}

.row-list__row {
  padding-block: 0.75rem;
  border-bottom: 1px solid var(--color-border);
  overflow-wrap: anywhere;
}

.row-list__name {
  font-weight: var(--weight-strong);
}

.row-list__facts {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}
</style>
