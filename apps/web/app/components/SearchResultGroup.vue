<script setup lang="ts">
import type { SearchGroup, SearchResult } from "@pma/db";

/** One meeting and what matched in it. */
const props = defineProps<{
  group: Omit<SearchGroup, "results"> & {
    path: string;
    results: (SearchResult & {
      path: string;
      allMatchesPath: string | null;
      recordingUrl: string | null;
    })[];
  };
  /** Whether the search is within this meeting, so nothing is left out. */
  only: boolean;
}>();

const locale = useLocale();
const route = useRoute();
const meeting = computed(() => props.group.meeting);

/** The body, place and date, whichever the title doesn't already give. */
const about = computed(() =>
  [
    isNamedForBody(meeting.value.displayTitle, meeting.value.bodyName)
      ? null
      : meeting.value.bodyName,
    meeting.value.placeName,
    formatMeetingDate(meeting.value.startAt, meeting.value.timeZone, locale),
  ]
    .filter(Boolean)
    .join(", "),
);

/** Whether the title is one of the matches. */
const inHeading = computed(() => meeting.value.heading.some((s) => s.match));
const leftOut = computed(
  () =>
    props.group.matches -
    props.group.results.length -
    (inHeading.value ? 1 : 0),
);

/** The same search in this meeting only, from its first page. */
const allInMeeting = computed(() => ({
  path: "/search",
  query: { ...route.query, meeting: meeting.value.id, page: undefined },
}));
</script>

<template>
  <h2 class="group__title">
    <NuxtLink :to="group.path"
      ><HighlightedText :segments="meeting.heading"
    /></NuxtLink>
  </h2>
  <p class="group__about text-muted">
    {{ about }}
    <template v-if="transcriptStatusDisplay(meeting.transcript, 'list')">
      · <TranscriptStatusTag :status="meeting.transcript" />
    </template>
  </p>
  <ul v-if="group.results.length" class="group__matches">
    <li v-for="r in group.results" :key="r.id" class="match">
      <p class="match__kind text-muted">
        {{
          r.artifactType
            ? artifactLabel(r.artifactType, r.provenance?.stage)
            : "Agenda item"
        }}{{ r.agendaNumber ? ` ${r.agendaNumber}` : ""
        }}{{
          r.attachments > 0
            ? `, with ${r.attachments === 1 ? "an attachment" : `${r.attachments} attachments`}`
            : ""
        }}
      </p>
      <h3 class="match__title">
        <NuxtLink :to="r.path"
          ><HighlightedText :segments="r.title" /><template v-if="r.passage">
            at {{ formatOffset(r.passage.start) }}</template
          ></NuxtLink
        >
      </h3>
      <p v-if="r.excerpt" class="match__excerpt">
        <HighlightedText :segments="r.excerpt" />
      </p>
      <RecordSource
        v-if="r.provenance"
        :source="r.provenance"
        :time-zone="meeting.timeZone"
      />
      <p v-if="r.allMatchesPath" class="group__more">
        <NuxtLink :to="r.allMatchesPath"
          >See all matches in this transcript</NuxtLink
        >
        <template v-if="r.recordingUrl">
          ·
          <a :href="r.recordingUrl" rel="external noopener"
            >Play recording here</a
          >
        </template>
      </p>
    </li>
  </ul>
  <p v-if="!only && leftOut > 0" class="group__more">
    <NuxtLink :to="allInMeeting"
      >See all {{ group.matches.toLocaleString(locale) }} matches in this
      meeting</NuxtLink
    >
  </p>
</template>

<style scoped>
.group__title {
  margin: 0 0 0.25rem;
  font-size: var(--text-lg);
}

.group__about,
.group__more,
.match__kind {
  margin-bottom: 0;
  font-size: var(--text-sm);
}

.group__matches {
  display: grid;
  gap: var(--space-2);
  max-width: none;
  margin: var(--space-2) 0 0;
  padding: 0 0 0 var(--space-2);
  border-left: 2px solid var(--color-border);
  list-style: none;
}

.match__title {
  margin: 0.125rem 0 0;
  font-size: var(--text-base);
  font-weight: var(--weight-strong);
  line-height: 1.4;
}

.match__excerpt {
  margin: 0.25rem 0 0;
}

.group__about {
  max-width: none;
}

.group__more {
  margin-top: var(--space-2);
}
</style>
