<script setup lang="ts">
import type { LinkedVersion } from "~/utils/document-links";

import type { ListedMeeting } from "./MeetingRows.vue";

/** One of a favorite body's two meetings, with links to a past one's records. */
const props = defineProps<{
  /** Which one it is, such as "Next meeting". */
  label: string;
  meeting: ListedMeeting;
  past?: boolean;
  /** The current version of each record found. */
  records?: (LinkedVersion & { type: string; stage: string | null })[];
}>();

const locale = useLocale();
const when = computed(() =>
  formatMeetingTime(
    props.meeting.startAt,
    props.meeting.timeZone,
    locale,
    props.meeting.startTimeUnknown,
  ),
);
const links = computed(() =>
  (props.records ?? []).map((record) => ({
    type: record.type,
    label: artifactLabel(record.type, record.stage),
    links: documentLinks(record.type, record),
  })),
);
/** The transcript is on the meeting's page, not the publisher's site. */
const transcript = computed(() =>
  ["official", "captions", "machine"].includes(props.meeting.transcript)
    ? transcriptStatusDisplay(props.meeting.transcript, "list")?.label
    : undefined,
);
/** Read out after each link, since every row has the same ones. */
const about = computed(() => `${props.meeting.displayTitle}, ${when.value}`);
</script>

<template>
  <div class="favorite-meeting">
    <p>
      {{ label }}: <MeetingLink :meeting="meeting" /> {{ " "
      }}<MeetingStatusTag :status="meeting.status" :past="past" /><br />
      <time :datetime="machineStart(meeting)">{{ when }}</time>
    </p>
    <ul v-if="links.length || transcript" role="list">
      <li v-if="transcript">
        <NuxtLink :to="`${meeting.path}#transcript`"
          >{{ transcript
          }}<span class="visually-hidden"> for {{ about }}</span></NuxtLink
        >
      </li>
      <li v-for="record in links" :key="record.type">
        <DocumentLinks
          :links="record.links"
          :label="record.label"
          :about="about"
        />
      </li>
    </ul>
    <p v-else-if="past">No records found yet</p>
  </div>
</template>

<style scoped>
.favorite-meeting p {
  margin: var(--space-1) 0 0;
}

.favorite-meeting ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem var(--space-2);
  max-width: none;
  margin: 0.25rem 0 0;
  padding: 0;
  list-style: none;
}

.favorite-meeting li {
  min-width: 0;
  margin: 0;
}
</style>
