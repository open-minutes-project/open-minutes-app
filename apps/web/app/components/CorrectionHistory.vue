<script setup lang="ts">
/**
 * Fields people corrected on a record, with the old and new values, why, and
 * when. Says whether a contributor or an admin made each, never who
 * (ADR 0012).
 */
export interface CorrectionEntry {
  field: string;
  before: unknown;
  after: unknown;
  by: "contributor" | "admin";
  note: string | null;
  evidenceUrl: string | null;
  at: string;
}

const props = defineProps<{
  corrections: CorrectionEntry[];
  /** The meeting's time zone, to show times and dates in. */
  timeZone: string;
}>();

const locale = useLocale();
const headingId = useId();

const byLabel = {
  contributor: "a contributor, checked by an admin",
  admin: "an admin",
};
</script>

<template>
  <section
    v-if="props.corrections.length"
    class="corrections"
    :aria-labelledby="headingId"
  >
    <h2 :id="headingId">
      <AppTag tone="yellow">Corrected</AppTag> Corrections
    </h2>
    <p class="text-muted">
      These details were corrected by people, not by the government's site.
      Imports leave them as they are.
    </p>
    <ul>
      <li v-for="(c, index) in props.corrections" :key="index">
        <strong>{{ meetingFieldLabels[c.field] ?? c.field }}</strong>
        changed from
        {{ showMeetingValue(c.field, c.before, props.timeZone, locale) }} to
        {{ showMeetingValue(c.field, c.after, props.timeZone, locale) }} by
        {{ byLabel[c.by] }}, on
        {{ formatMeetingDate(c.at, props.timeZone, locale) }}.
        <template v-if="c.note"> “{{ c.note }}”</template>
        <template v-if="c.evidenceUrl">
          <a :href="c.evidenceUrl" rel="external noopener nofollow"
            >Source<span class="visually-hidden">
              for the
              {{ meetingFieldLabels[c.field] ?? c.field }} correction</span
            ></a
          >.
        </template>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.corrections h2 {
  font-size: var(--text-lg);
}

.corrections ul {
  padding-left: var(--space-3);
}

.corrections li {
  margin-bottom: var(--space-1);
}
</style>
