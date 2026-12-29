<script setup lang="ts">
import type { TranscriptMark } from "~/utils/transcript-marks";

const props = defineProps<{
  marks: TranscriptMark[];
  /** The transcript's artifact ID, to link its paragraphs. */
  artifactId: string;
}>();

const named = computed(() => props.marks.some((m) => m.title));
const label = computed(() =>
  named.value ? "Jump to an agenda item or time" : "Jump to a time",
);

/**
 * Folded on phones, where the transcript is just below. Wide screens show it
 * beside the transcript: CSS unfolds it, and this says so to screen readers.
 */
const open = ref(false);
onMounted(() => {
  open.value = matchMedia("(min-width: 64rem)").matches;
});
</script>

<template>
  <nav v-if="marks.length" class="transcript-jumps" :aria-label="label">
    <details :open="open">
      <summary>{{ label }}</summary>
      <ul :class="{ 'transcript-jumps__items': named }">
        <li v-for="mark in marks" :key="`${mark.label} ${mark.title}`">
          <a :href="`#${passageAnchor(artifactId, mark.start)}`"
            ><span class="transcript-jumps__time">{{ mark.label }}</span
            ><template v-if="mark.title">{{ " " }}{{ mark.title }}</template></a
          >
        </li>
      </ul>
    </details>
  </nav>
</template>

<style scoped>
.transcript-jumps {
  margin-bottom: var(--space-2);
  font-size: var(--text-sm);
}

.transcript-jumps summary {
  width: fit-content;
  min-height: 1.5rem;
  font-weight: var(--weight-label);
  cursor: pointer;
}

.transcript-jumps__time {
  font-variant-numeric: tabular-nums;
}

/* Times wrap as a row of small quiet chips. */
.transcript-jumps ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin: var(--space-1) 0 0;
  padding: 0;
  list-style: none;
}

.transcript-jumps a,
.transcript-jumps a:visited {
  display: inline-block;
  padding: 0.125rem 0.5rem;
  border-radius: var(--radius-sm);
  background: var(--color-paper-muted);
  color: var(--color-ink);
  text-decoration: none;
}

.transcript-jumps a:hover {
  background: var(--color-highlight-tint);
  color: var(--color-on-highlight-tint);
}

/* With agenda items, each takes a row: its time, then its title. */
.transcript-jumps .transcript-jumps__items {
  display: block;
}

.transcript-jumps__items li {
  border-top: 1px solid var(--color-border);
}

.transcript-jumps__items a,
.transcript-jumps__items a:visited {
  display: grid;
  grid-template-columns: 4rem minmax(0, 1fr);
  padding: 0.375rem 0;
  border-radius: 0;
  background: none;
}

.transcript-jumps__items .transcript-jumps__time {
  color: var(--color-ink-muted);
}

@media (min-width: 64rem) {
  .transcript-jumps summary {
    color: var(--color-ink-muted);
    list-style: none;
    pointer-events: none;
  }

  .transcript-jumps summary::-webkit-details-marker {
    display: none;
  }

  /* Unfolded before JavaScript runs, where the browser allows it. */
  .transcript-jumps details::details-content {
    block-size: auto;
    content-visibility: visible;
  }
}

@media print {
  .transcript-jumps {
    display: none;
  }
}
</style>
