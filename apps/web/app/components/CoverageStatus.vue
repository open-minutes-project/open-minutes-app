<script setup lang="ts">
import type { StatusLook } from "~/utils/status-looks";

/** One cell of a body's coverage table. */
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
  { symbol: string; label: string; look: StatusLook }
> = {
  present: { symbol: "✓", label: "Found", look: "plain" },
  missing: { symbol: "✗", label: "Missing", look: "red" },
  pending: { symbol: "…", label: "Not yet due", look: "muted" },
  not_expected: { symbol: "–", label: "Not expected", look: "muted" },
};

const tag = computed(() => display[props.state]);
</script>

<template>
  <span class="coverage-status" :class="`coverage-status--${state}`">
    <StatusLabel :look="tag.look"
      ><span class="coverage-status__symbol" aria-hidden="true">{{
        tag.symbol
      }}</span
      >{{ tag.label }}</StatusLabel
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

/* The ✓ and × symbols already mark the state, so the tag drops its dot. */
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
