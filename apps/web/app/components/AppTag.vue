<script setup lang="ts">
/** Tag colors. Each tone pairs dark text with a pale tint (8:1 or better). */
export type TagTone = "blue" | "green" | "red" | "yellow" | "gray";

withDefaults(defineProps<{ tone?: TagTone }>(), { tone: "gray" });
</script>

<template>
  <strong class="tag" :class="`tag--${tone}`"><slot /></strong>
</template>

<style scoped>
/* Text always names the state, so color is never the only signal. */
/* A square status label with a solid edge; the words carry the meaning. */
.tag {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  padding: 0 0.5rem;
  border: 2px solid currentcolor;
  border-radius: 0;
  font-size: var(--text-xs);
  font-weight: 800;
  line-height: 1.5;
  white-space: nowrap;
}

/* Keeps tags visible in Windows high-contrast mode. */
@media (forced-colors: active) {
  .tag {
    border: 1px solid CanvasText;
  }
}

.tag--blue {
  background: var(--tag-blue-bg);
  color: var(--tag-blue-fg);
}

.tag--green {
  background: var(--tag-green-bg);
  color: var(--tag-green-fg);
}

.tag--red {
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}

.tag--yellow {
  background: var(--tag-yellow-bg);
  color: var(--tag-yellow-fg);
}

.tag--gray {
  background: var(--tag-gray-bg);
  color: var(--tag-gray-fg);
}
</style>
