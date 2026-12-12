<script setup lang="ts">
const { data: links } = await useFetch("/api/admin/links");

useHead({
  title: "Broken links",
  meta: [{ name: "robots", content: "noindex" }],
});

const columns = [
  { key: "record", label: "Record" },
  { key: "meeting", label: "Meeting" },
  { key: "found", label: "What the check found" },
  { key: "lastOk", label: "Last worked" },
  { key: "fallback", label: "Fallback" },
];

/** One row per broken or moved link. */
const rows = computed(() =>
  (links.value ?? []).map((l) => ({
    id: `${l.artifact.id} ${l.url}`,
    record: l.artifact.title ?? artifactLabel(l.artifact.type),
    status: l.status,
    url: l.url,
    meeting: `${l.meeting.title}, ${formatMeetingDate(l.meeting.startAt, l.meeting.timeZone)}`,
    meetingPath: l.meetingPath,
    found: l.status === "moved" ? `Moved to ${l.finalUrl}` : (l.detail ?? ""),
    lastOk: l.lastOkAt
      ? formatMeetingDate(l.lastOkAt, l.meeting.timeZone)
      : "Never",
    cached: l.artifact.cached,
    archiveUrl: l.archiveUrl,
  })),
);
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Broken links' }]"
  />
  <PageHeading title="Broken links">
    <p>
      Published links are checked about once a week. A link is broken after
      two failed checks in a row; the meeting page then links the saved copy or
      an Internet Archive snapshot instead.
    </p>
  </PageHeading>

  <DataTable
    v-if="rows.length"
    caption="Broken and moved links"
    :columns="columns"
    :rows="rows"
    row-key="id"
    row-header="record"
  >
    <template #cell-record="{ row }">
      <ExternalDocumentLink :href="row.url" :label="row.record" />
      {{ " " }}
      <AppTag :tone="row.status === 'broken' ? 'red' : 'gray'">{{
        row.status === "broken" ? "Broken" : "Moved"
      }}</AppTag>
    </template>
    <template #cell-meeting="{ row }">
      <NuxtLink :to="row.meetingPath">{{ row.meeting }}</NuxtLink>
    </template>
    <template #cell-fallback="{ row }">
      <template v-if="row.cached">Saved copy</template>
      <a
        v-else-if="row.archiveUrl"
        :href="row.archiveUrl"
        rel="external noopener"
        >Internet Archive</a
      >
      <span v-else class="text-muted">None</span>
    </template>
  </DataTable>
  <p v-else data-testid="no-broken-links">No broken or moved links.</p>
</template>
