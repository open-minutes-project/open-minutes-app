<script setup lang="ts">
import type { MeetingStatus } from "./MeetingStatusTag.vue";
import type { TranscriptStatus } from "./TranscriptStatusTag.vue";

/** A meeting as the lists on a body's page show it. */
export interface ListedMeeting {
  id: string;
  path: string;
  displayTitle: string;
  status: MeetingStatus;
  startAt: string;
  startTimeUnknown: boolean;
  timeZone: string;
  closed: boolean;
  transcript: TranscriptStatus;
  artifactTypes: string[];
}

/**
 * Meetings by day, each with its name, exceptions and records. A day's date
 * shows once however many meetings it has.
 */
const props = defineProps<{
  meetings: ListedMeeting[];
  /** Writes whole dates and the time, for meetings to go to. */
  inFull?: boolean;
}>();

const locale = useLocale();
const now = Date.now();

const rows = computed(() => {
  let last = "";
  return props.meetings.map((m) => {
    const date = props.inFull
      ? formatMeetingDate(m.startAt, m.timeZone, locale)
      : formatDayInMonth(m.startAt, m.timeZone, locale);
    const again = date === last;
    last = date;
    const past = Date.parse(m.startAt) < now;
    const facts = recordsText(m);
    if (facts.length === 0 && past && m.status !== "cancelled") {
      facts.push("No records found yet");
    }
    if (props.inFull) {
      facts.unshift(
        meetingDateParts(m.startAt, m.timeZone, locale, m.startTimeUnknown)
          .time,
      );
    }
    return { meeting: m, date, again, past, facts };
  });
});
</script>

<template>
  <ul class="meeting-rows" role="list">
    <li
      v-for="{ meeting, date, again, past, facts } in rows"
      :key="meeting.id"
      :class="{ 'meeting-rows__same-day': again }"
    >
      <!-- The link reads the date out. -->
      <span class="meeting-rows__date" aria-hidden="true">{{
        again ? "" : date
      }}</span>
      <div>
        <MeetingLink :meeting="meeting" class="meeting-rows__link" />
        {{ " "
        }}<MeetingStatusTag :status="meeting.status" :past="past" /><template
          v-if="meeting.closed"
          >{{ " " }}<AppTag tone="red">Closed to the public</AppTag></template
        >
        <p v-if="facts.length">{{ facts.join(" · ") }}</p>
      </div>
    </li>
  </ul>
</template>

<style scoped>
/* One date column for every row, as wide as the longest date. */
.meeting-rows {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  column-gap: var(--space-2);
  max-width: none;
  margin: 0;
  padding: 0;
  list-style: none;
}

.meeting-rows li {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  margin: 0;
  padding-block: 0.75rem;
  border-top: 1px solid var(--color-border);
  overflow-wrap: anywhere;
}

.meeting-rows .meeting-rows__same-day {
  padding-top: 0;
  border-top: 0;
}

.meeting-rows__date {
  min-width: 3.75rem;
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-label);
  white-space: nowrap;
}

.meeting-rows__link {
  font-weight: var(--weight-strong);
}

.meeting-rows p {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}
</style>
