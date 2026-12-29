<script setup lang="ts">
/**
 * A meeting beside its date, like a page from a desk calendar. The date is
 * only for the eye, so say it in the slot for screen readers.
 */
const props = defineProps<{
  startAt: string;
  timeZone: string;
  /** Marks the one meeting that matters most, in yellow. */
  highlight?: boolean;
}>();

const locale = useLocale();
const date = computed(() =>
  meetingDateParts(props.startAt, props.timeZone, locale),
);
</script>

<template>
  <div class="meeting-entry">
    <span
      class="meeting-entry__date"
      :class="{ 'meeting-entry__date--highlight': highlight }"
      aria-hidden="true"
    >
      <span>{{ date.month }}</span>
      <strong>{{ date.day }}</strong>
    </span>
    <div class="meeting-entry__about"><slot /></div>
  </div>
</template>

<style scoped>
.meeting-entry {
  display: grid;
  grid-template-columns: 3.75rem minmax(0, 1fr);
  gap: var(--space-2);
  align-items: center;
  overflow-wrap: anywhere;
}

.meeting-entry__date {
  display: grid;
  align-content: center;
  align-self: start;
  min-height: 3.75rem;
  border-radius: var(--radius);
  background: var(--color-paper-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-label);
  line-height: 1.2;
  text-align: center;
}

.meeting-entry__date strong {
  font-size: var(--text-xl);
  font-weight: var(--weight-heading);
  letter-spacing: -0.02em;
  line-height: 1.1;
}

.meeting-entry__date--highlight {
  background: var(--color-highlight);
  color: var(--color-on-highlight);
}

.meeting-entry__about :slotted(p) {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}
</style>
