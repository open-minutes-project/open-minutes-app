<script setup lang="ts" generic="Row extends Record<string, unknown>">
/** One column. `key` names the row field and the `cell-<key>` slot. */
export interface Column {
  key: string;
  label: string;
  /** Right-align figures so they line up by place value. */
  numeric?: boolean;
  /** Set in monospace, for dates, times and identifiers. */
  mono?: boolean;
}

defineProps<{
  /** Visible title of the table; also its accessible name. */
  caption: string;
  columns: Column[];
  rows: Row[];
  /** Field that uniquely identifies a row. */
  rowKey: keyof Row & string;
  /** Column whose cell names the row; rendered as a row header. */
  rowHeader?: string;
}>();

const captionId = useId();
</script>

<template>
  <!--
    Wide tables scroll inside a focusable region so keyboard users can scroll
    them too (WCAG 2.1.1) without the whole page scrolling sideways.
  -->
  <div
    class="table-scroll"
    role="region"
    :aria-labelledby="captionId"
    tabindex="0"
  >
    <table class="data-table">
      <caption :id="captionId">
        {{ caption }}
      </caption>
      <thead>
        <tr>
          <th
            v-for="column in columns"
            :key="column.key"
            scope="col"
            :class="{ numeric: column.numeric }"
          >
            {{ column.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="String(row[rowKey])">
          <template v-for="column in columns" :key="column.key">
            <component
              :is="column.key === rowHeader ? 'th' : 'td'"
              :scope="column.key === rowHeader ? 'row' : undefined"
              :class="{ numeric: column.numeric, mono: column.mono }"
            >
              <slot :name="`cell-${column.key}`" :row="row">
                {{ row[column.key] }}
              </slot>
            </component>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
/* A card holding the table; wide tables scroll inside it. */
.table-scroll {
  max-width: 100%;
  margin-bottom: var(--space-4);
  overflow-x: auto;
  border: var(--border-strong);
  border-radius: var(--radius);
  background: var(--color-paper);
  box-shadow: var(--shadow-card);
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
}

caption {
  padding: var(--space-2) var(--space-3);
  border-bottom: var(--border-strong);
  font-size: var(--text-lg);
  font-weight: 900;
  letter-spacing: -0.02em;
  text-align: left;
}

th,
td {
  padding: 0.75rem var(--space-2);
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  vertical-align: top;
}

th:first-child,
td:first-child {
  padding-left: var(--space-3);
}

th:last-child,
td:last-child {
  padding-right: var(--space-3);
}

thead th {
  padding-block: var(--space-1);
  border-bottom: var(--border-strong);
  background: var(--color-paper);
  color: var(--color-ink);
  font-size: var(--text-xs);
  font-weight: 800;
  white-space: nowrap;
}

tbody tr:last-child > * {
  border-bottom: 0;
}

tbody tr:hover > * {
  background: var(--color-highlight-tint);
}

tbody th {
  font-weight: 700;
}

.numeric {
  text-align: right;
}
</style>
