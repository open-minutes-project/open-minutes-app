<script setup lang="ts">
/** The star beside the word that says whether something is a favorite. */
defineProps<{ filled?: boolean }>();
</script>

<template>
  <svg
    class="favorite-star"
    :class="{ 'favorite-star--filled': filled }"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    <path
      d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"
    />
  </svg>
</template>

<style scoped>
.favorite-star {
  flex: none;
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentcolor;
  stroke-width: 2;
  stroke-linejoin: round;
}

.favorite-star--filled {
  fill: currentcolor;
}
</style>
