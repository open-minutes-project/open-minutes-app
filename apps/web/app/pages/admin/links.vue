<script setup lang="ts">
const locale = useLocale();
const adminTime = useAdminTime();
const { data: links } = await useFetch("/api/admin/links", {
  default: () => ({ records: [], press: [] }),
});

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
  links.value.records.map((l) => ({
    id: `${l.artifact.id} ${l.url}`,
    record: l.artifact.title ?? artifactLabel(l.artifact.type),
    status: l.status,
    url: l.url,
    meeting: `${l.meeting.title}, ${formatMeetingDate(l.meeting.startAt, l.meeting.timeZone, locale)}`,
    meetingPath: l.meetingPath,
    found: l.status === "moved" ? `Moved to ${l.finalUrl}` : (l.detail ?? ""),
    lastOk: l.lastOkAt
      ? formatMeetingDate(l.lastOkAt, l.meeting.timeZone, locale)
      : "Never",
    cached: l.artifact.cached,
    archiveUrl: l.archiveUrl,
  })),
);

const pressColumns = [
  { key: "headline", label: "Article" },
  { key: "found", label: "What the check found" },
  { key: "lastOk", label: "Last worked" },
  { key: "archive", label: "Archived copy" },
];

/** One row per press item whose link is broken or moved (#33). */
const pressRows = computed(() =>
  links.value.press.map((l) => ({
    id: l.pressItem.id,
    headline: l.pressItem.headline,
    outlet: l.pressItem.outlet,
    status: l.status,
    url: l.url,
    found: l.status === "moved" ? `Moved to ${l.finalUrl}` : (l.detail ?? ""),
    lastOk: l.lastOkAt ? adminTime(l.lastOkAt) : "Never",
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
      Published links are checked about once a week. A link is broken after two
      failed checks in a row; the meeting page then links the saved copy or an
      Internet Archive snapshot instead.
    </p>
  </PageHeading>

  <DataTable
    v-if="rows.length"
    caption="Broken and moved record links"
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

  <DataTable
    v-if="pressRows.length"
    caption="Broken and moved press coverage links"
    :columns="pressColumns"
    :rows="pressRows"
    row-key="id"
    row-header="headline"
  >
    <template #cell-headline="{ row }">
      <ExternalDocumentLink :href="row.url" :label="row.headline" />
      {{ " " }}
      <AppTag :tone="row.status === 'broken' ? 'red' : 'gray'">{{
        row.status === "broken" ? "Broken" : "Moved"
      }}</AppTag>
      <br /><NuxtLink :to="`/admin/press/${row.id}`"
        >Edit<span class="visually-hidden"> {{ row.headline }}</span></NuxtLink
      >
      <span class="text-muted"> · {{ row.outlet }}</span>
    </template>
    <template #cell-archive="{ row }">
      <a v-if="row.archiveUrl" :href="row.archiveUrl" rel="external noopener"
        >Archived copy</a
      >
      <span v-else class="text-muted">None</span>
    </template>
  </DataTable>

  <p
    v-if="rows.length === 0 && pressRows.length === 0"
    data-testid="no-broken-links"
  >
    No broken or moved links.
  </p>
</template>
