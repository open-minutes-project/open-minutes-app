<script setup lang="ts">
import type { MeetingStatus } from "./MeetingStatusTag.vue";

/** The parts of a meeting that say when, where and by whom it's held. */
export interface MeetingFactsData {
  status: MeetingStatus;
  startAt: string;
  startTimeUnknown: boolean;
  timeZone: string;
  location: string | null;
  notice: string | null;
  closed: boolean;
  closedAuthorities: string[];
  rescheduledTo: {
    path: string;
    startAt: string;
    startTimeUnknown: boolean;
    timeZone: string;
  } | null;
  bodies: {
    id: string;
    name: string;
    path: string;
    jurisdiction: { name: string };
  }[];
}

/** A meeting's status, time and place in one line, and what else to know. */
const props = defineProps<{
  meeting: MeetingFactsData;
  /** Whether its start has passed. */
  past: boolean;
}>();

const locale = useLocale();

const time = computed(() =>
  formatMeetingWeekday(
    props.meeting.startAt,
    props.meeting.timeZone,
    locale,
    props.meeting.startTimeUnknown,
  ),
);
/** It didn't happen at the time shown. */
const moved = computed(
  () =>
    props.meeting.status === "cancelled" ||
    props.meeting.status === "rescheduled",
);
</script>

<template>
  <div class="meeting-facts">
    <p data-testid="meeting-facts">
      <MeetingStatusTag :status="meeting.status" :past="past" place="page" />
      <template v-if="meeting.closed">
        {{ " " }}<AppTag tone="red">Closed to the public</AppTag>
      </template>
      {{ moved ? "Was set for" : "" }} {{ time
      }}<template v-if="meeting.location"> · {{ meeting.location }}</template>
    </p>
    <p v-if="meeting.rescheduledTo">
      Moved to
      <NuxtLink :to="meeting.rescheduledTo.path">{{
        formatMeetingTime(
          meeting.rescheduledTo.startAt,
          meeting.rescheduledTo.timeZone,
          locale,
          meeting.rescheduledTo.startTimeUnknown,
        )
      }}</NuxtLink
      >.
    </p>
    <p v-if="meeting.notice">The publisher's notice: “{{ meeting.notice }}”</p>
    <p v-if="meeting.closed">
      <template v-if="meeting.closedAuthorities.length"
        >Why it was closed: {{ meeting.closedAuthorities.join("; ") }}</template
      >
      <template v-else>The agenda didn't cite a reason to close it.</template>
    </p>
    <div v-if="meeting.bodies.length > 1" class="meeting-facts__together">
      <span id="meeting-together">Meeting together:</span>
      <ul role="list" aria-labelledby="meeting-together">
        <li v-for="body in meeting.bodies" :key="body.id">
          <NuxtLink :to="body.path">{{ body.name }}</NuxtLink> ({{
            body.jurisdiction.name
          }})
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.meeting-facts p {
  margin-bottom: var(--space-1);
}

.meeting-facts > :last-child {
  margin-bottom: 0;
}

/* The bodies read as one line that wraps, not a list with bullets. */
.meeting-facts__together {
  font-size: var(--text-sm);
}

.meeting-facts__together ul {
  display: inline;
  padding: 0;
  list-style: none;
}

.meeting-facts__together span {
  margin-right: 0.25em;
}

.meeting-facts__together li {
  display: inline;
}

.meeting-facts__together li + li::before {
  content: " · ";
}
</style>
