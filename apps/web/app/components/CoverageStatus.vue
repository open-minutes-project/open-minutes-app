<script setup lang="ts">
import type { TagTone } from "./AppTag.vue";

/** One cell of a body's coverage table (issue #24). */
export type CoverageState = "present" | "missing" | "pending" | "not_expected";

const props = defineProps<{
  state: CoverageState;
  /** For a missing or pending record: whether the law requires it. */
  level?: "required" | "expected" | null;
  /** For a pending record: when it's due, in words. */
  due?: string | null;
}>();

// Text and a symbol name every state, so color is never the only signal.
const display: Record<
  CoverageState,
  { symbol: string; label: string; tone: TagTone }
> = {
  present: { symbol: "✓", label: "Found", tone: "green" },
  missing: { symbol: "✗", label: "Missing", tone: "red" },
  pending: { symbol: "…", label: "Not yet due", tone: "yellow" },
  not_expected: { symbol: "–", label: "Not expected", tone: "gray" },
};

const tag = computed(() => display[props.state]);
</script>

<template>
  <span class="coverage-status" :class="`coverage-status--${state}`">
    <AppTag :tone="tag.tone"
      ><span class="coverage-status__symbol" aria-hidden="true">{{
        tag.symbol
      }}</span
      >{{ tag.label }}</AppTag
    >
    <span
      v-if="state === 'missing' && level === 'required'"
      class="coverage-status__note"
      >Required by law</span
    >
    <span v-if="state === 'pending' && due" class="coverage-status__note"
      >Due {{ due }}</span
    >
  </span>
</template>

<style scoped>
.coverage-status {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.125rem;
}

/* Missing records also get a heavier outline, visible without color. */
.coverage-status--missing :deep(.tag) {
  outline: 2px solid currentcolor;
  outline-offset: -2px;
}

.coverage-status--not_expected :deep(.tag) {
  font-weight: 400;
}

/* The ✓ and × symbols already mark the state, so the pill drops its dot. */
.coverage-status :deep(.tag)::before {
  display: none;
}

.coverage-status__symbol {
  margin-right: 0.25em;
}

.coverage-status__note {
  font-size: var(--text-sm);
}
</style>
