<script setup lang="ts">
/**
 * What people corrected on a meeting: its details, records' links and who
 * its speakers are, with the old and new values and when. Says whether a
 * reader, a contributor or an admin made each, never who (ADR 0012).
 */
export interface CorrectionEntry {
  kind: "field" | "link" | "speakers";
  field: string;
  before: unknown;
  after: unknown;
  by: "reader" | "contributor" | "admin";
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
  reader: "a reader, checked by an admin",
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
    <h2 :id="headingId">Corrections</h2>
    <p class="text-muted">
      These details were corrected by people, not by an official source. Imports
      leave them as they are.
    </p>
    <ul>
      <li v-for="(c, index) in props.corrections" :key="index">
        <template v-if="c.kind === 'speakers'">
          <strong>Speakers’ names</strong> set for
          {{ c.after === 1 ? "1 speaker" : `${c.after} speakers` }} by
        </template>
        <template v-else-if="c.kind === 'link'">
          <strong>{{ artifactLabel(c.field) }} link</strong>
          changed from <BreakableText :text="String(c.before)" /> to
          <BreakableText :text="String(c.after)" /> by
        </template>
        <template v-else>
          <strong>{{ meetingFieldLabels[c.field] ?? c.field }}</strong>
          changed from
          {{ showMeetingValue(c.field, c.before, props.timeZone, locale) }} to
          {{ showMeetingValue(c.field, c.after, props.timeZone, locale) }} by
        </template>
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
.corrections ul {
  padding-left: var(--space-3);
}

.corrections li {
  margin-bottom: var(--space-1);
}
</style>
