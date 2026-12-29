<script setup lang="ts" generic="Row extends Record<string, unknown>">
/** One column. `key` names the row field and the `cell-<key>` slot. */
export interface Column {
  key: string;
  label: string;
  /** Right-align figures, set to one width, so they line up. */
  numeric?: boolean;
}

defineProps<{
  /** Visible title of the table; also its accessible name. */
  caption: string;
  /** What the rows leave out, read with the caption. */
  note?: string;
  columns: Column[];
  rows: Row[];
  /** Field that uniquely identifies a row. */
  rowKey: keyof Row & string;
  /** Column whose cell names the row; rendered as a row header. */
  rowHeader?: string;
  /** Stays a table on phones, for a few short columns of figures. */
  compact?: boolean;
}>();

const captionId = useId();
</script>

<template>
  <!--
    On wide screens, a table that is still too wide scrolls inside a
    focusable region so keyboard users can scroll it too (WCAG 2.1.1). On
    narrow screens each row becomes a card, with every cell labelled by its
    column. The explicit roles keep table semantics when CSS changes display.
  -->
  <div
    class="table-scroll"
    :class="{ 'table-scroll--compact': compact }"
    role="region"
    :aria-labelledby="captionId"
    tabindex="0"
  >
    <table class="data-table" role="table">
      <caption>
        <span :id="captionId">{{ caption }}</span>
        <span v-if="note" class="caption__note">{{ note }}</span>
      </caption>
      <thead role="rowgroup">
        <tr role="row">
          <th
            v-for="column in columns"
            :key="column.key"
            scope="col"
            role="columnheader"
            :class="{ numeric: column.numeric }"
          >
            {{ column.label }}
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        <tr v-for="row in rows" :key="String(row[rowKey])" role="row">
          <template v-for="column in columns" :key="column.key">
            <component
              :is="column.key === rowHeader ? 'th' : 'td'"
              :scope="column.key === rowHeader ? 'row' : undefined"
              :role="column.key === rowHeader ? 'rowheader' : 'cell'"
              :class="{ numeric: column.numeric }"
              :data-label="column.label"
            >
              <div class="cell">
                <slot :name="`cell-${column.key}`" :row="row">{{
                  row[column.key]
                }}</slot>
              </div>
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
  container-type: inline-size;
  max-width: 100%;
  margin-bottom: var(--space-4);
  overflow-x: auto;
  border: var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--color-paper);
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
}

caption {
  padding: 0.875rem 1.25rem;
  border-bottom: 1px solid var(--color-border);
  font-size: var(--text-lg);
  font-weight: var(--weight-heading);
  letter-spacing: var(--tracking-heading);
  text-align: left;
}

.caption__note {
  display: block;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  font-weight: 400;
  letter-spacing: normal;
}

th,
td {
  padding: 0.625rem 0.75rem;
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  vertical-align: top;
}

th:first-child,
td:first-child {
  padding-left: 1.25rem;
}

th:last-child,
td:last-child {
  padding-right: 1.25rem;
}

thead th {
  padding-block: 0.5rem;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-paper-muted);
  color: var(--color-ink-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-label);
  white-space: nowrap;
}

tbody tr:last-child > * {
  border-bottom: 0;
}

tbody tr:hover > * {
  background: var(--color-paper-muted);
}

tbody th {
  font-weight: var(--weight-strong);
}

.numeric {
  font-variant-numeric: tabular-nums;
  text-align: right;
}

/*
 * Narrow: each row is a card. The row's name leads, then each other cell on
 * its own line under its column's label.
 */
@container (max-width: 36rem) {
  .table-scroll:not(.table-scroll--compact) .data-table thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .table-scroll:not(.table-scroll--compact) .data-table tbody,
  .table-scroll:not(.table-scroll--compact) .data-table tr {
    display: block;
  }

  .table-scroll:not(.table-scroll--compact) .data-table tbody tr {
    padding: 0.75rem 1.25rem;
    border-bottom: 1px solid var(--color-border);
  }

  .table-scroll:not(.table-scroll--compact) .data-table tbody tr:last-child {
    border-bottom: 0;
  }

  .table-scroll:not(.table-scroll--compact) .data-table tbody tr > * {
    display: grid;
    grid-template-columns: minmax(6rem, 35%) 1fr;
    gap: var(--space-1);
    padding: 0.125rem 0;
    border-bottom: 0;
    text-align: left;
  }

  .table-scroll:not(.table-scroll--compact) .data-table tbody tr > *::before {
    content: attr(data-label);
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
    font-weight: var(--weight-label);
    line-height: 1.9;
  }

  /* The row's name needs no label: it is the card's title. */
  .table-scroll:not(.table-scroll--compact) .data-table tbody th[scope="row"] {
    display: block;
    padding-bottom: 0.25rem;
    font-size: var(--text-base);
  }

  .table-scroll:not(.table-scroll--compact)
    .data-table
    tbody
    th[scope="row"]::before {
    content: none;
  }

  .table-scroll:not(.table-scroll--compact)
    .data-table
    tbody
    tr
    > :has(> .cell:empty) {
    display: none;
  }

  .table-scroll:not(.table-scroll--compact) .data-table tbody tr:hover {
    background: var(--color-paper-muted);
  }

  caption {
    padding-inline: 1.25rem;
  }
}

@container (max-width: 36rem) {
  .table-scroll--compact :is(th, td) {
    padding: 0.5rem 0.375rem;
  }

  .table-scroll--compact :is(th, td):first-child {
    padding-left: 0.875rem;
  }

  .table-scroll--compact :is(th, td):last-child {
    padding-right: 0.875rem;
  }

  .table-scroll--compact thead th {
    vertical-align: bottom;
    white-space: normal;
  }
}
</style>
