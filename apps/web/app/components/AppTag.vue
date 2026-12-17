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
/* A soft pill with a colored dot; the words carry the meaning. */
.tag {
  display: inline-flex;
  gap: 0.3125rem;
  align-items: center;
  padding: 0.0625rem 0.5rem;
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: var(--weight-label);
  line-height: 1.5;
  white-space: nowrap;
}

.tag::before {
  content: "";
  flex: none;
  width: 0.375rem;
  height: 0.375rem;
  border-radius: 50%;
  background: var(--dot);
}

/* Keeps tags visible in Windows high-contrast mode. */
@media (forced-colors: active) {
  .tag {
    border: 1px solid CanvasText;
  }
}

.tag--blue {
  --dot: var(--tag-blue-dot);

  background: var(--tag-blue-bg);
  color: var(--tag-blue-fg);
}

.tag--green {
  --dot: var(--tag-green-dot);

  background: var(--tag-green-bg);
  color: var(--tag-green-fg);
}

.tag--red {
  --dot: var(--tag-red-dot);

  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}

.tag--yellow {
  --dot: var(--tag-yellow-dot);

  background: var(--tag-yellow-bg);
  color: var(--tag-yellow-fg);
}

.tag--gray {
  --dot: var(--tag-gray-dot);

  background: var(--tag-gray-bg);
  color: var(--tag-gray-fg);
}
</style>
