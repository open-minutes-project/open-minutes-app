<script setup lang="ts">
import type { NearbyMeeting } from "@pma/db";

/** Meetings of several bodies beside their dates, each named by its body. */
const props = defineProps<{
  meetings: (NearbyMeeting & { path: string })[];
  /** The one meeting to mark in yellow. */
  highlightId?: string;
  /** Says why that one is marked, such as "Next meeting". */
  highlightLabel?: string;
  /** Says which place each body belongs to. */
  showPlace?: boolean;
}>();

const locale = useLocale();
const now = Date.now();
const entries = computed(() =>
  props.meetings.map((m) => ({
    meeting: m,
    time: timeBesideDate(
      m.startAt,
      m.timeZone,
      locale,
      now,
      m.startTimeUnknown,
    ),
    about: [
      titleBesideBody(m.displayTitle, m.body),
      props.showPlace ? m.place : "",
    ]
      .filter(Boolean)
      .join(", "),
    date: formatMeetingDate(m.startAt, m.timeZone, locale),
  })),
);
</script>

<template>
  <ul class="meeting-entries" role="list">
    <li v-for="{ meeting: m, time, about, date } in entries" :key="m.id">
      <MeetingEntry
        :start-at="m.startAt"
        :time-zone="m.timeZone"
        :highlight="m.id === highlightId"
      >
        <p
          v-if="highlightLabel && m.id === highlightId"
          class="meeting-entries__label"
        >
          {{ highlightLabel }}
        </p>
        <NuxtLink :to="m.path" class="meeting-entries__link"
          >{{ m.body
          }}<span class="visually-hidden"
            >, <template v-if="about">{{ about }}, </template>{{ date }}</span
          ></NuxtLink
        >
        <MeetingStatusTag
          v-if="m.status === 'rescheduled'"
          :status="m.status"
        />
        <p v-if="about">{{ about }}</p>
        <p>
          <time :datetime="machineStart(m)">{{ time }}</time>
        </p>
      </MeetingEntry>
    </li>
  </ul>
</template>

<style scoped>
.meeting-entries {
  max-width: none;
  margin: 0;
  padding: 0;
  list-style: none;
}

.meeting-entries li {
  margin: 0;
  padding-block: 0.625rem;
}

.meeting-entries li .meeting-entries__label {
  color: var(--color-ink);
  font-weight: var(--weight-label);
}

.meeting-entries__link {
  font-weight: var(--weight-strong);
  line-height: 1.35;
}

.meeting-entries__link + .tag {
  margin-left: var(--space-1);
}
</style>
