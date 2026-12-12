<script setup lang="ts">
defineProps<{
  /** URL of the copy kept on this site. */
  href: string;
  /** What the document is, read out after "Saved copy" for screen readers. */
  label: string;
}>();
</script>

<template>
  <!-- A copy kept here, for when the publisher's link moves or breaks. -->
  <a :href="href" class="saved-copy"
    >Saved copy<span class="visually-hidden"> of {{ label }}</span></a
  >
</template>

<style scoped>
.saved-copy {
  font-size: var(--text-sm);
}
</style>
