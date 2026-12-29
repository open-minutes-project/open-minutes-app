<script setup lang="ts">
/** A meeting's name as a link. Many share a name, so its date is read out. */
defineProps<{
  meeting: {
    path: string;
    displayTitle: string;
    startAt: string;
    timeZone: string;
  };
}>();

const locale = useLocale();
</script>

<template>
  <NuxtLink :to="meeting.path"
    >{{ meeting.displayTitle
    }}<span class="visually-hidden"
      >,
      {{ formatMeetingDate(meeting.startAt, meeting.timeZone, locale) }}</span
    ></NuxtLink
  >
</template>
