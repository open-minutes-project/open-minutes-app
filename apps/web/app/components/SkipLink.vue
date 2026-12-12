<script setup lang="ts">
defineProps<{
  /** The id of the element to skip to, usually the main landmark. */
  target: string;
}>();
</script>

<template>
  <a :href="`#${target}`" class="skip-link">Skip to main content</a>
</template>

<style scoped>
/* Off-screen until focused, then shown above the header (GOV.UK pattern). */
.skip-link {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 10;
  padding: var(--space-1) var(--space-2);
  transform: translateY(-100%);
}

.skip-link:focus,
.skip-link:focus-visible {
  transform: none;
}
</style>
