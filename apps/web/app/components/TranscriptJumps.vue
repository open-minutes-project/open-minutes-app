<script setup lang="ts">
import type { TranscriptMark } from "~/utils/transcript-marks";

const props = defineProps<{
  marks: TranscriptMark[];
  /** The transcript's artifact ID, to link its paragraphs. */
  artifactId: string;
}>();

/** A long agenda folds, so the transcript stays near. */
const FOLD_AFTER = 12;

const folds = computed(
  () => props.marks.some((m) => m.title) && props.marks.length > FOLD_AFTER,
);
</script>

<template>
  <nav
    v-if="marks.length"
    class="transcript-jumps"
    :aria-label="
      marks.some((m) => m.title)
        ? 'Jump to an agenda item or time'
        : 'Jump to a time'
    "
  >
    <span v-if="!folds" class="transcript-jumps__label" aria-hidden="true"
      >Jump to</span
    >
    <component :is="folds ? 'details' : 'div'">
      <summary v-if="folds">Jump to an agenda item or time</summary>
      <ul>
        <li v-for="mark in marks" :key="`${mark.label} ${mark.title}`">
          <a :href="`#${passageAnchor(artifactId, mark.start)}`"
            >{{ mark.label
            }}<template v-if="mark.title"
              >{{ " " }}{{ mark.title }}</template
            ></a
          >
        </li>
      </ul>
    </component>
  </nav>
</template>

<style scoped>
.transcript-jumps {
  display: flex;
  gap: 0.25rem var(--space-1);
  align-items: baseline;
  max-width: 44rem;
  margin-bottom: var(--space-2);
  font-size: var(--text-sm);
}

.transcript-jumps__label {
  flex: none;
  color: var(--color-ink-muted);
}

.transcript-jumps summary {
  cursor: pointer;
}

/* Marks wrap as a row of small quiet chips. */
.transcript-jumps ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-variant-numeric: tabular-nums;
}

.transcript-jumps details ul {
  margin-top: var(--space-1);
}

.transcript-jumps li a,
.transcript-jumps li a:visited {
  display: inline-block;
  padding: 0.125rem 0.5rem;
  border-radius: var(--radius-sm);
  background: var(--color-paper-muted);
  color: var(--color-ink);
  text-decoration: none;
}

.transcript-jumps li a:hover {
  background: var(--color-highlight-tint);
  color: var(--color-on-highlight-tint);
}
</style>
