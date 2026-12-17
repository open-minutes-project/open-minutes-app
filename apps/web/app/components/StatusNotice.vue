<script setup lang="ts">
/**
 * A short confirmation after a form post, such as "Your suggestion was sent
 * for review". Announced politely to screen readers.
 */
defineProps<{ title: string }>();
</script>

<template>
  <div class="status-notice" role="status">
    <p class="status-notice__title">{{ title }}</p>
    <slot />
  </div>
</template>

<style scoped>
.status-notice {
  margin-bottom: var(--space-4);
  padding: var(--space-2) var(--space-3);
  border: var(--border-strong);
  border-left: 3px solid var(--color-highlight);
  border-radius: var(--radius);
  background: var(--color-paper);
}

.status-notice__title {
  margin: 0;
  font-weight: var(--weight-strong);
}

.status-notice :slotted(p) {
  margin: var(--space-1) 0 0;
}
</style>
