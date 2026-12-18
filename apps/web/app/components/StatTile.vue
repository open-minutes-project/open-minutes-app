<script setup lang="ts">
import type { RouteLocationRaw } from "vue-router";

/**
 * One figure on the admin Overview, linking to the list behind it. A tone
 * other than neutral marks a figure that needs attention.
 */
const props = defineProps<{
  label: string;
  value: string | number;
  /** A short line under the figure, such as what it counts. */
  detail?: string;
  to?: RouteLocationRaw;
  tone?: "neutral" | "attention";
  testId?: string;
}>();
</script>

<template>
  <NuxtLink
    v-if="props.to"
    :to="props.to"
    class="stat-tile"
    :class="{ 'stat-tile--attention': props.tone === 'attention' }"
    :data-testid="props.testId"
  >
    <span class="stat-tile__label">{{ props.label }}</span>
    <span class="stat-tile__value">{{ props.value }}</span>
    <span v-if="props.detail" class="stat-tile__detail">{{
      props.detail
    }}</span>
  </NuxtLink>
  <div
    v-else
    class="stat-tile"
    :class="{ 'stat-tile--attention': props.tone === 'attention' }"
    :data-testid="props.testId"
  >
    <span class="stat-tile__label">{{ props.label }}</span>
    <span class="stat-tile__value">{{ props.value }}</span>
    <span v-if="props.detail" class="stat-tile__detail">{{
      props.detail
    }}</span>
  </div>
</template>

<style scoped>
.stat-tile,
.stat-tile:visited {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-paper);
  color: var(--color-ink);
  text-decoration: none;
}

a.stat-tile:hover {
  border-color: var(--color-ink-muted);
  background: var(--color-hover);
}

.stat-tile--attention {
  box-shadow: inset 4px 0 var(--tag-red-dot);
}

.stat-tile__label {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  font-weight: var(--weight-label);
}

.stat-tile__value {
  font-size: var(--text-xl);
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-strong);
  line-height: 1.2;
}

.stat-tile__detail {
  color: var(--color-ink-muted);
  font-size: var(--text-xs);
}
</style>
