<script setup lang="ts">
import type { RouteLocationRaw } from "vue-router";

/** One step in the trail. The last one is the current page and has no link. */
export interface Breadcrumb {
  label: string;
  to?: RouteLocationRaw;
}

defineProps<{
  items: Breadcrumb[];
}>();
</script>

<template>
  <nav aria-label="Breadcrumb" class="breadcrumbs">
    <ol>
      <li v-for="(item, index) in items" :key="index">
        <NuxtLink v-if="item.to && index < items.length - 1" :to="item.to">{{
          item.label
        }}</NuxtLink>
        <span v-else aria-current="page">{{ item.label }}</span>
      </li>
    </ol>
  </nav>
</template>

<style scoped>
.breadcrumbs {
  margin-bottom: var(--space-3);
  font-size: var(--text-sm);
}

.breadcrumbs ol {
  display: flex;
  flex-wrap: wrap;
  max-width: none;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Chevron separators drawn in CSS so screen readers don't announce them. */
.breadcrumbs li + li::before {
  content: "";
  display: inline-block;
  width: 0.4em;
  height: 0.4em;
  margin-inline: 0.6em 0.7em;
  border-top: 1px solid var(--color-ink-muted);
  border-right: 1px solid var(--color-ink-muted);
  transform: translateY(-0.1em) rotate(45deg);
}

.breadcrumbs a:visited {
  color: var(--color-link);
}

/*
 * Phones: only a link back up one level, as the page's own heading already
 * names where you are. Saves lines that would otherwise wrap.
 */
@media (max-width: 40rem) {
  /* The link's own padding does the rest. */
  .breadcrumbs {
    margin-bottom: var(--space-1);
  }

  .breadcrumbs li {
    display: none;
  }

  /* Side by side, so the arrow stays beside a link of several lines. */
  .breadcrumbs li:nth-last-child(2) {
    display: flex;
    align-items: baseline;
  }

  .breadcrumbs li:nth-last-child(2)::before {
    content: "";
    border: 0;
    flex: none;
    width: 0.4em;
    height: 0.4em;
    margin-inline: 0.15em 0.5em;
    border-bottom: 1px solid var(--color-ink-muted);
    border-left: 1px solid var(--color-ink-muted);
    transform: translateY(-0.1em) rotate(45deg);
  }

  .breadcrumbs li:nth-last-child(2) a {
    display: inline-block;
    padding-block: 0.5rem;
  }
}
</style>
