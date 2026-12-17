<script setup lang="ts">
defineProps<{
  /** The page's one `h1`. */
  title: string;
  /** Short context shown above the title, such as the body's name. */
  caption?: string;
}>();
</script>

<template>
  <div class="page-heading">
    <h1>
      <span v-if="caption" class="page-heading__caption">{{ caption }}</span>
      {{ title }}
    </h1>
    <div v-if="$slots.default" class="lede">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.page-heading {
  margin-bottom: var(--space-4);
}

.page-heading h1 {
  margin-bottom: var(--space-1);
}

/* Part of the h1 so screen readers hear the context with the title. */
.page-heading__caption {
  display: block;
  margin-bottom: 0.25rem;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  font-weight: var(--weight-label);
  letter-spacing: normal;
}

.page-heading .lede :deep(p:last-child) {
  margin-bottom: 0;
}
</style>
