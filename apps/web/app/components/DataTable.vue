<script setup lang="ts" generic="Row extends Record<string, unknown>">
/** One column. `key` names the row field and the `cell-<key>` slot. */
export interface Column {
  key: string;
  label: string;
  /** Right-align figures so they line up by place value. */
  numeric?: boolean;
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
              :class="{ numeric: column.numeric }"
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
.table-scroll {
  max-width: 100%;
  margin-bottom: var(--space-4);
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
}

caption {
  margin-bottom: var(--space-1);
  font-size: var(--text-lg);
  font-weight: 700;
  text-align: left;
}

th,
td {
  padding: var(--space-1) var(--space-2) var(--space-1) 0;
  border-bottom: 1px solid var(--color-rule);
  text-align: left;
  vertical-align: top;
}

thead th {
  border-bottom-width: 2px;
  border-bottom-color: var(--color-ink);
}

tbody th {
  font-weight: 700;
}

.numeric {
  text-align: right;
}

th:last-child,
td:last-child {
  padding-right: 0;
}
</style>
