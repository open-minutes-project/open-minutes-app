<script setup lang="ts">
const locale = useLocale();
const route = useRoute();

const [{ data: body, error: failed }, { data: coverage, error: noCoverage }] =
  await Promise.all([
    useFetch(() => `/api/bodies/${route.params.id}`),
    useFetch(() => `/api/bodies/${route.params.id}/coverage`),
  ]);

if (!body.value || !coverage.value) {
  throw createError(pageError(failed.value ?? noCoverage.value));
}

const bodyName = computed(() =>
  body.value
    ? bodyWithPlace(body.value.name, body.value.jurisdiction.name)
    : "",
);

useHead({ title: () => `Missing records: ${bodyName.value}` });

const columnLabels = {
  agenda: "Agenda",
  packet: "Agenda packet",
  minutes: "Minutes",
  recording: "Recording",
} as const;

const summaryColumns = [
  { key: "record", label: "Record" },
  { key: "percent", label: "Found (%)", numeric: true },
  { key: "present", label: "Found", numeric: true },
  { key: "missing", label: "Missing", numeric: true },
  { key: "pending", label: "Not yet due", numeric: true },
];

const summaryRows = computed(() =>
  Object.entries(columnLabels).map(([key, record]) => {
    const s = coverage.value!.summary[key as keyof typeof columnLabels];
    return {
      key,
      record,
      percent: s.percent === null ? "Nothing due yet" : `${s.percent}%`,
      present: s.present,
      missing: s.missing,
      pending: s.pending,
    };
  }),
);

const meetingColumns = [
  { key: "date", label: "Date" },
  { key: "title", label: "Meeting" },
  ...Object.entries(columnLabels).map(([key, label]) => ({ key, label })),
];

const meetingRows = computed(() =>
  coverage.value!.meetings.map((m) => ({
    agenda: m.cells.agenda,
    packet: m.cells.packet,
    minutes: m.cells.minutes,
    recording: m.cells.recording,
    id: m.id,
    path: m.path,
    date: formatMeetingDate(m.startAt, m.timeZone, locale),
    title: m.displayTitle,
    status: m.status,
    closed: m.closed,
    past: new Date(m.startAt) < new Date(),
    timeZone: m.timeZone,
  })),
);
</script>

<template>
  <template v-if="body && coverage">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: 'Bodies', to: '/find?show=bodies' },
        { label: bodyName, to: body.path },
        { label: 'Missing records' },
      ]"
    />
    <PageHeading title="Missing records" :caption="bodyName" caption-in-trail>
      <p>
        Which of its meetings are missing which records. Gaps are shown, not
        hidden: "Missing" means this site hasn't found the record online, not
        that anyone broke the law.
      </p>
    </PageHeading>

    <DataTable
      caption="Found and missing, by record"
      :columns="summaryColumns"
      :rows="summaryRows"
      row-key="key"
      row-header="record"
      compact
    />

    <DataTable
      v-if="meetingRows.length"
      caption="Records by meeting"
      note="Past meetings were held unless marked."
      :columns="meetingColumns"
      :rows="meetingRows"
      row-key="id"
      row-header="date"
    >
      <template #cell-date="{ row }">
        <NuxtLink :to="row.path">{{ row.date }}</NuxtLink>
      </template>
      <template #cell-title="{ row }">
        {{ row.title }}
        <MeetingStatusTag :status="row.status" :past="row.past" />
        <template v-if="row.closed">
          {{ " " }}<AppTag tone="red">Closed to the public</AppTag>
        </template>
      </template>
      <template
        v-for="column in Object.keys(
          columnLabels,
        ) as (keyof typeof columnLabels)[]"
        :key="column"
        #[`cell-${column}`]="{ row }"
      >
        <CoverageStatus
          :state="row[column].state"
          :due="
            row[column].dueAt
              ? formatMeetingDate(row[column].dueAt, row.timeZone, locale)
              : null
          "
        />
      </template>
    </DataTable>
    <p v-else>We haven't found any of its meetings yet.</p>

    <h2>What's expected</h2>
    <p>
      Every meeting that was held is expected to have an agenda and packet
      before it starts, minutes within 21 days, and a recording within 7 days.
      Cancelled meetings and closed sessions aren't expected to have any.
    </p>
  </template>
</template>
