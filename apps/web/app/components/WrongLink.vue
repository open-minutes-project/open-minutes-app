<script setup lang="ts">
/** Leads to the form that reports a record's wrong link (ADR 0028). */
defineProps<{
  /** The record's artifact ID. */
  record: string;
  /** What the record is, such as "Agenda", only read out. */
  label: string;
  /** What it belongs to, only read out. */
  about?: string;
}>();
</script>

<template>
  <NuxtLink
    :to="{ path: '/links/suggest', query: { record } }"
    class="wrong-link"
    rel="nofollow"
    >Wrong link?<span class="visually-hidden">
      {{ label }}{{ about ? ` for ${about}` : "" }}</span
    ></NuxtLink
  >
</template>

<style scoped>
.wrong-link {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  white-space: nowrap;
}
</style>
