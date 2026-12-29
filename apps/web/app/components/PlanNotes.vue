<script setup lang="ts">
/** What to know before approving a change, or several that share it. */
import type { PlanNote } from "~/utils/plan-display";

defineProps<{ notes: PlanNote[] }>();
</script>

<template>
  <ul v-if="notes.length" class="plan-notes" role="list">
    <li v-for="note in notes" :key="note.text">
      <strong v-if="note.lead">{{ note.lead }}</strong> {{ note.text }}
    </li>
  </ul>
</template>

<style scoped>
.plan-notes {
  padding: 0;
  font-size: var(--text-sm);
  list-style: none;
}
</style>
