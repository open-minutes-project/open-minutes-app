<script setup lang="ts">
const locale = useLocale();
const route = useRoute();

const [{ data: body }, { data: coverage }] = await Promise.all([
  useFetch(() => `/api/bodies/${route.params.id}`),
  useFetch(() => `/api/bodies/${route.params.id}/coverage`),
]);

if (!body.value || !coverage.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Page not found",
    fatal: true,
  });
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
  { key: "requiredMissing", label: "Missing, required by law", numeric: true },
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
      requiredMissing: s.requiredMissing,
      pending: s.pending,
    };
  }),
);

const meetingColumns = [
  { key: "date", label: "Date", mono: true },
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
    timeZone: m.timeZone,
  })),
);

const ruleLevelLabels: Record<string, string> = {
  required: "Required by law",
  expected: "Expected",
  voluntary: "Voluntary",
};

/**
 * Names a rule's records in words.
 * @param types Artifact types, any one of which meets the rule.
 * @returns Such as "Minutes, audio or video".
 */
function typeList(types: string[]): string {
  const names = types.map((t, i) => {
    const label = artifactTypeLabels[t] ?? t;
    return i === 0 ? label : label.toLowerCase();
  });
  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`
    : (names[0] ?? "");
}

/**
 * Says when a rule's records are due.
 * @param days Days after the meeting; 0 is before it.
 * @returns Such as "within 21 days", or an empty string.
 */
function dueText(days: number | null): string {
  if (days === null) return "";
  return days === 0 ? "before the meeting" : `within ${days} days`;
}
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
    <PageHeading title="Missing records" :caption="bodyName">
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
    />

    <DataTable
      v-if="meetingRows.length"
      caption="Records by meeting"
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
        <template
          v-if="row.status === 'cancelled' || row.status === 'rescheduled'"
        >
          {{ " " }}<MeetingStatusTag :status="row.status" />
        </template>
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
          :level="row[column].level"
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
    <template v-if="coverage.rules.length">
      <p>These rules apply to it as well:</p>
      <ul class="rules">
        <li v-for="rule in coverage.rules" :key="rule.id ?? 0">
          <strong>{{ ruleLevelLabels[rule.level] }}:</strong>
          {{ typeList(rule.types) }}
          <template v-if="dueText(rule.dueDays)">
            {{ dueText(rule.dueDays) }}</template
          ><template v-if="rule.online">, posted online</template>
          <template v-if="rule.validFrom">
            for meetings from {{ formatDate(rule.validFrom, locale) }}</template
          ><template v-if="rule.citation">
            (<a
              v-if="rule.sourceUrl"
              :href="rule.sourceUrl"
              rel="external noopener"
              >{{ rule.citation }}</a
            ><template v-else>{{ rule.citation }}</template>)</template
          >. {{ rule.note }}
        </li>
      </ul>
    </template>
    <p v-else>
      We haven't recorded which law applies to it yet, so only the general
      expectations above apply.
    </p>
  </template>
</template>

<style scoped>
.rules li + li {
  margin-top: var(--space-1);
}
</style>
