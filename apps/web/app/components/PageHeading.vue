<script setup lang="ts">
defineProps<{
  /** The page's one `h1`. */
  title: string;
  /** Short context shown above the title, such as the body's name. */
  caption?: string;
  /** The phone's link back up says the same, so there it's only read out. */
  captionInTrail?: boolean;
}>();
</script>

<template>
  <div class="page-heading">
    <h1>
      <span
        v-if="caption"
        class="page-heading__caption"
        :class="{ 'page-heading__caption--in-trail': captionInTrail }"
        >{{ caption }}</span
      >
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

/* The same width at which the breadcrumbs become one link. */
@media (max-width: 40rem) {
  .page-heading {
    margin-bottom: var(--space-3);
  }

  .page-heading__caption--in-trail {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}

.page-heading .lede :deep(p:last-child) {
  margin-bottom: 0;
}
</style>
