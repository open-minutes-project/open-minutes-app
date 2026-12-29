<script setup lang="ts">
/** A meeting to go to instead. */
interface Neighbor {
  path: string;
  displayTitle: string;
  startAt: string;
  timeZone: string;
}

/** Says a meeting was cancelled, and links the ones before and after it. */
const props = defineProps<{
  neighbors: { previous: Neighbor | null; next: Neighbor | null } | null;
}>();

const locale = useLocale();

const links = computed(() =>
  [
    { label: "Previous meeting", meeting: props.neighbors?.previous },
    { label: "Next meeting", meeting: props.neighbors?.next },
  ].flatMap(({ label, meeting }) =>
    meeting
      ? [
          {
            label,
            path: meeting.path,
            text: `${meeting.displayTitle}, ${formatMeetingDate(meeting.startAt, meeting.timeZone, locale)}`,
          },
        ]
      : [],
  ),
);
</script>

<template>
  <!-- Part of the page from the start, so it isn't announced as a change. -->
  <StatusNotice
    title="This meeting was cancelled"
    role="note"
    data-testid="meeting-cancelled"
  >
    <p v-for="link in links" :key="link.label">
      {{ link.label }}: <NuxtLink :to="link.path">{{ link.text }}</NuxtLink>
    </p>
  </StatusNotice>
</template>
