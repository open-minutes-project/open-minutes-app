<script setup lang="ts">
/** The bookmark beside the word that says whether something is saved. */
defineProps<{ filled?: boolean }>();
</script>

<template>
  <svg
    class="save-mark"
    :class="{ 'save-mark--filled': filled }"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M6 3.5h12v17l-6-4.5-6 4.5z" />
  </svg>
</template>

<style scoped>
.save-mark {
  flex: none;
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentcolor;
  stroke-width: 2;
  stroke-linejoin: round;
}

.save-mark--filled {
  fill: currentcolor;
}
</style>
