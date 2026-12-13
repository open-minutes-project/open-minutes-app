<script setup lang="ts">
const locale = useLocale();
const { data: review } = await useFetch("/api/admin/backfill");

useHead({
  title: "Recordings backfill",
  meta: [{ name: "robots", content: "noindex" }],
});

const videoColumns = [
  { key: "title", label: "Video" },
  { key: "published", label: "Published" },
  { key: "reason", label: "Why it has no meeting" },
];

const meetingColumns = [
  { key: "meeting", label: "Meeting" },
  { key: "body", label: "Body" },
];

const TIME_ZONE = "America/Los_Angeles";

/** One row per dataset video with no meeting. */
const videos = computed(() =>
  (review.value?.unmatched ?? []).map((v) => ({
    id: v.youtube_id,
    title: v.title,
    url: `https://www.youtube.com/watch?v=${v.youtube_id}`,
    published: formatMeetingDate(v.published_at, TIME_ZONE, locale),
    reason: v.unmatched_reason ?? "Not checked yet",
  })),
);

/** One row per meeting with no recording. */
const meetings = computed(() =>
  (review.value?.withoutVideo ?? []).map((m) => ({
    id: m.id,
    meeting: `${m.title}, ${formatMeetingDate(m.startAt, m.timeZone, locale)}`,
    path: m.path,
    body: m.bodyName,
  })),
);
</script>

<template>
  <AppBreadcrumbs
    :items="[
      { label: 'Admin', to: '/admin' },
      { label: 'Recordings backfill' },
    ]"
  />
  <PageHeading title="Recordings backfill">
    <p>
      Older recordings and their captions come from the DistrictView dataset
      (public domain). Each video is matched to the meeting held the day it
      names; videos are matched again as older meetings are imported.
    </p>
  </PageHeading>

  <h2>Videos with no meeting</h2>
  <DataTable
    v-if="videos.length"
    caption="Dataset videos with no meeting"
    :columns="videoColumns"
    :rows="videos"
    row-key="id"
    row-header="title"
  >
    <template #cell-title="{ row }">
      <a :href="row.url" rel="external noopener">{{ row.title }}</a>
    </template>
  </DataTable>
  <p v-else data-testid="no-unmatched-videos">Every video has a meeting.</p>

  <h2>Meetings with no recording</h2>
  <p>Held meetings in the same years as the dataset's videos.</p>
  <DataTable
    v-if="meetings.length"
    caption="Meetings with no recording"
    :columns="meetingColumns"
    :rows="meetings"
    row-key="id"
    row-header="meeting"
  >
    <template #cell-meeting="{ row }">
      <NuxtLink :to="row.path">{{ row.meeting }}</NuxtLink>
    </template>
  </DataTable>
  <p v-else data-testid="no-meetings-without-video">
    Every meeting in those years has a recording.
  </p>
</template>
