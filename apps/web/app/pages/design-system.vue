<script setup lang="ts">
import type { MeetingStatus } from "~/components/MeetingStatusTag.vue";
import type { TranscriptStatus } from "~/components/TranscriptStatusTag.vue";

const meetingStatuses: {
  label: string;
  status: MeetingStatus;
  past: boolean;
}[] = [
  { label: "Scheduled", status: "scheduled", past: false },
  { label: "Held", status: "held", past: true },
  { label: "Not confirmed as held", status: "scheduled", past: true },
  { label: "Cancelled", status: "cancelled", past: false },
  { label: "Rescheduled", status: "rescheduled", past: false },
];
const transcriptStatuses = Object.entries(transcriptStatusLabels).map(
  ([status, label]) => ({ status: status as TranscriptStatus, label }),
);
const statusColumns = [
  { key: "label", label: "Status" },
  { key: "list", label: "In a list" },
  { key: "page", label: "On the meeting page" },
];

const typeSizes = [
  { token: "--text-2xl", use: "h1" },
  { token: "--text-xl", use: "h2" },
  {
    token: "--text-lg",
    use: "h3, table captions and side-column headings",
  },
  {
    token: "--text-base",
    use: "Body text, transcripts and list titles",
  },
  {
    token: "--text-sm",
    use: "Tables, details, form labels, buttons and side notes",
  },
  {
    token: "--text-xs",
    use: "Tags, column headings and counts",
  },
];
const typeColumns = [
  { key: "token", label: "Token" },
  { key: "sample", label: "Sample" },
  { key: "use", label: "Use" },
];

// Reference page for the shared components, and the fixture the automated
// accessibility checks run against. Not linked from the site.
useHead({
  title: "Design system",
  meta: [{ name: "robots", content: "noindex" }],
});

const columns = [
  { key: "date", label: "Date" },
  { key: "body", label: "Body" },
  { key: "agenda", label: "Agenda" },
  { key: "items", label: "Agenda items", numeric: true },
];

const rows: {
  id: string;
  date: string;
  body: string;
  status: MeetingStatus;
  agendaUrl: string | null;
  items: number;
}[] = [
  {
    id: "m1",
    date: "8 January 2027",
    body: "Board of County Commissioners",
    status: "scheduled",
    agendaUrl: "https://www.clackamas.us/meetings/bcc/business",
    items: 14,
  },
  {
    id: "m2",
    date: "11 December 2026",
    body: "Planning Commission",
    status: "held",
    agendaUrl: "https://www.clackamas.us/meetings/planning",
    items: 6,
  },
  {
    id: "m3",
    date: "4 December 2026",
    body: "City Council",
    status: "cancelled",
    agendaUrl: null,
    items: 0,
  },
  {
    id: "m4",
    date: "2 December 2026",
    body: "School Board",
    status: "rescheduled",
    agendaUrl: null,
    items: 9,
  },
];
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Home', to: '/' }, { label: 'Design system' }]"
  />
  <PageHeading title="Design system" caption="Open Minutes Project">
    <p>The shared components every page is built from.</p>
  </PageHeading>

  <h2>Type</h2>
  <p>
    Every size comes from a token. Figures share one width only in number
    columns and recording times, never in dates.
  </p>
  <DataTable
    caption="Type sizes"
    :columns="typeColumns"
    :rows="typeSizes"
    row-key="token"
    row-header="token"
  >
    <template #cell-token="{ row }">
      <code>{{ row.token }}</code>
    </template>
    <template #cell-sample="{ row }">
      <span :style="{ fontSize: `var(${row.token})` }">City Council</span>
    </template>
  </DataTable>

  <h2>Tags and statuses</h2>
  <p>
    A tag marks an exception. Usual states are plain text, or are left out where
    a sentence on the page covers them. Every status is in words, so nothing
    depends on color. On public pages, yellow means only the current place, a
    choice, a match, a notice or keyboard focus.
  </p>
  <DataTable
    caption="Meeting status"
    :columns="statusColumns"
    :rows="meetingStatuses"
    row-key="label"
    row-header="label"
  >
    <template #cell-list="{ row }">
      <span
        v-if="!meetingStatusDisplay(row.status, row.past, 'list')"
        class="text-muted"
        >Left out</span
      >
      <MeetingStatusTag :status="row.status" :past="row.past" />
    </template>
    <template #cell-page="{ row }">
      <MeetingStatusTag :status="row.status" :past="row.past" place="page" />
    </template>
  </DataTable>
  <DataTable
    caption="Transcript status"
    :columns="statusColumns"
    :rows="transcriptStatuses"
    row-key="status"
    row-header="label"
  >
    <template #cell-list="{ row }">
      <span
        v-if="!transcriptStatusDisplay(row.status, 'list')"
        class="text-muted"
        >Left out</span
      >
      <TranscriptStatusTag :status="row.status" />
    </template>
    <template #cell-page="{ row }">
      <span
        v-if="!transcriptStatusDisplay(row.status, 'page')"
        class="text-muted"
        >A sentence instead</span
      >
      <TranscriptStatusTag :status="row.status" place="page" />
    </template>
  </DataTable>

  <h2>Coverage status</h2>
  <p>
    <CoverageStatus state="present" />
    {{ " " }}
    <CoverageStatus state="missing" />
    {{ " " }}
    <CoverageStatus state="pending" due="24 December 2026" />
    {{ " " }}
    <CoverageStatus state="not_expected" />
  </p>

  <h2>Import status</h2>
  <p>
    <ImportStatusTag status="running" />
    {{ " " }}
    <ImportStatusTag status="succeeded" />
    {{ " " }}
    <ImportStatusTag status="partial" />
    {{ " " }}
    <ImportStatusTag status="failed" />
  </p>

  <h2>Job status</h2>
  <p>
    <JobStatusTag status="queued" />
    {{ " " }}
    <JobStatusTag status="running" />
    {{ " " }}
    <JobStatusTag status="succeeded" />
    {{ " " }}
    <JobStatusTag status="partial" />
    {{ " " }}
    <JobStatusTag status="failed" />
    {{ " " }}
    <JobStatusTag status="cancelled" />
    {{ " " }}
    <JobStatusTag status="paused" />
  </p>

  <h2>Stat tiles</h2>
  <div class="ds-stat-tiles">
    <StatTile label="Queued" :value="3" detail="Oldest since 9:12 AM" />
    <StatTile
      label="Failed in the last day"
      :value="2"
      detail="Failed or partly failed"
      tone="attention"
    />
    <StatTile label="Broken links" :value="0" detail="14 due for checking" />
  </div>

  <h2>Links and buttons</h2>
  <ol>
    <li>Main action: a filled button, at most one in a section.</li>
    <li>Other action: an outlined button.</li>
    <li>
      A record or page:
      <a href="#main-content">an underlined link in ink</a>, semi-bold when it
      names a row.
    </li>
    <li>
      A side note, such as an archived copy:
      <a href="#main-content" class="side-link">a smaller, muted link</a>.
    </li>
  </ol>
  <p>
    <button type="button" class="button">Primary action</button>
    {{ " " }}
    <button type="button" class="button button--secondary">
      Secondary action
    </button>
  </p>

  <h2>Links to external documents</h2>
  <ul class="record-list" role="list">
    <li>
      <DocumentLinks
        label="Agenda"
        :links="
          documentLinks('agenda', {
            mediaType: 'application/pdf',
            sourceUrl: 'https://www.clackamas.us/meetings/bcc/business',
            link: {
              status: 'ok',
              archiveUrl:
                'https://web.archive.org/web/2026/https://www.clackamas.us/meetings/bcc/business',
            },
          })
        "
      />
    </li>
    <li>
      <DocumentLinks
        label="Minutes"
        :links="
          documentLinks('minutes', {
            mediaType: 'application/pdf',
            sourceUrl: 'https://www.clackamas.us/gone.pdf',
            link: { status: 'broken', archiveUrl: null },
          })
        "
      />
    </li>
    <li>
      <DocumentLinks
        label="Staff report"
        :links="
          documentLinks('attachment', {
            mediaType: 'text/plain',
            sourceUrl: 'https://www.clackamas.us/report.txt',
            link: null,
          })
        "
      />
    </li>
    <li>
      <DocumentLinks
        label="Meeting recording"
        :links="
          documentLinks('video', {
            mediaType: null,
            sourceUrl: 'https://www.youtube.com/watch?v=removed',
            link: {
              status: 'broken',
              archiveUrl:
                'https://web.archive.org/web/2026/https://www.youtube.com/watch?v=removed',
            },
          })
        "
      />
    </li>
    <li>
      <DocumentLinks
        label="Public comment"
        :links="
          documentLinks('audio', {
            mediaType: 'audio/mpeg',
            sourceUrl: 'https://www.clackamas.us/comment.mp3',
            link: null,
          })
        "
      />
    </li>
    <li>
      <ExternalDocumentLink
        href="https://www.clackamas.us/"
        label="County website"
      />
    </li>
  </ul>

  <h2>Tables</h2>
  <p>For three or more columns, mostly filled, that people compare.</p>
  <DataTable
    caption="Recent meetings"
    note="Held unless marked."
    :columns="columns"
    :rows="rows"
    row-key="id"
    row-header="date"
  >
    <template #cell-body="{ row }">
      {{ row.body }} <MeetingStatusTag :status="row.status" />
    </template>
    <template #cell-agenda="{ row }">
      <ExternalDocumentLink
        v-if="row.agendaUrl"
        :href="row.agendaUrl"
        :kind="recordLinkKind('agenda', null, row.agendaUrl)"
        label="Agenda"
      />
      <span v-else class="text-muted">Not published</span>
    </template>
  </DataTable>

  <h2>Lists</h2>
  <p>For a name and one or two facts.</p>
  <RowList :rows="rows" row-key="id" label="Example meetings">
    <template #name="{ row }">
      <a href="#main-content">{{ row.body }}</a>
      {{ " " }}<MeetingStatusTag :status="row.status" />
    </template>
    <template #facts="{ row }">{{ row.date }}</template>
  </RowList>

  <h2>Meetings by date</h2>
  <p>
    For a few meetings that matter now. Only one is yellow: the next one going
    ahead, or else the latest.
  </p>
  <div class="date-entries">
    <MeetingEntry
      v-for="(startAt, i) in ['2026-12-18T02:30:00Z', '2026-12-04T18:00:00Z']"
      :key="startAt"
      :start-at="startAt"
      time-zone="America/Los_Angeles"
      :highlight="i === 0"
    >
      <a href="#main-content">{{
        i === 0 ? "City Council" : "Budget Hearing"
      }}</a>
      <p>{{ i === 0 ? "Thursday, 6:30 PM PST" : "Friday, 10:00 AM PST" }}</p>
    </MeetingEntry>
  </div>

  <h2>Detail lists</h2>
  <p>For labeled facts about one record.</p>
  <DetailList
    :items="[
      {
        label: 'Jurisdiction',
        value: 'Clackamas County',
        to: '/find?show=places',
      },
      { label: 'Kind', value: 'Board' },
      { label: 'Dissolved', value: null },
      {
        label: 'Website',
        value: 'Official page',
        href: 'https://www.clackamas.us',
      },
    ]"
  />

  <h2>Agendas</h2>
  <AgendaList
    :items="[
      {
        id: 'example-section',
        number: 'II',
        title: 'Housing Authority consent agenda',
        description: 'Routine items approved in one motion.',
        body: { name: 'Housing Authority', path: '/find?show=places' },
        matter: null,
        documents: [],
        children: [
          {
            id: 'example-item',
            number: 'II.A',
            title: 'Approval of an intergovernmental agreement',
            description: null,
            body: null,
            matter: { title: 'Zone change, File No. Z0000-00' },
            documents: [
              {
                id: 'example-doc',
                title: 'Staff report',
                type: 'Attachment',
                links: documentLinks('attachment', {
                  mediaType: 'application/pdf',
                  sourceUrl: 'https://www.clackamas.us/meetings/bcc/business',
                  link: null,
                }),
              },
            ],
            children: [],
          },
        ],
      },
    ]"
  />

  <MeetingTranscript
    :transcripts="[
      {
        artifactId: 'example-transcript',
        title: null,
        origin: 'machine',
        sourceUrl: 'https://archive.org/download/example/example.mp3',
        retrievedAt: '2026-12-04T17:00:00Z',
        speakers: [
          {
            speaker: 1,
            status: 'matched',
            name: 'Craig Roberts',
            role: 'Chair',
          },
          {
            speaker: 2,
            status: 'likely',
            name: 'Gary Schmidt',
            role: 'County Administrator',
          },
        ],
        passages: [
          {
            start: 0,
            text: 'Good morning. This meeting will come to order. All five commissioners are present.',
            href: 'https://www.youtube.com/watch?v=example&t=0s',
            turns: [
              {
                speaker: 1,
                start: 0,
                text: 'Good morning. This meeting will come to order.',
              },
              {
                speaker: 2,
                start: 8000,
                text: 'All five commissioners are present.',
              },
            ],
          },
          {
            start: 65000,
            text: 'Is there a motion? I move to approve the agreement. Second. Clerk, please call the poll. Commissioner Savas? Aye. Commissioner Helm? Aye. Motion passes.',
            href: 'https://www.youtube.com/watch?v=example&t=65s',
            turns: [
              {
                speaker: 1,
                start: 65000,
                text: 'Is there a motion?',
              },
              {
                speaker: 2,
                start: 67000,
                text: 'I move to approve the agreement.',
              },
              {
                speaker: 1,
                start: 70000,
                text: 'Second. Clerk, please call the poll. Commissioner Savas? Aye. Commissioner Helm? Aye. Motion passes.',
              },
            ],
          },
        ],
      },
    ]"
    time-zone="America/Los_Angeles"
    status="machine"
    path="/design-system"
  />

  <h2>Press coverage</h2>
  <p>
    News articles linked to a meeting or body, set apart from official records.
  </p>
  <PressCoverage
    :items="[
      {
        id: 'example-press',
        url: 'https://news.example.org/2026/12/bridge',
        headline: 'Commissioners approve Bull Run bridge agreement',
        outlet: 'Example Daily',
        author: 'Sam Reporter',
        publishedOn: '2026-12-04',
        archiveUrl:
          'https://web.archive.org/web/2026/https://news.example.org/',
        broken: false,
        agendaItems: [
          {
            id: 'example-item',
            number: 'II.A',
            title: 'Approval of an agreement',
          },
        ],
      },
    ]"
  />

  <h2>Form fields</h2>
  <p>
    A label, an optional hint and an error, wired for screen readers. Every form
    is a plain post, so it works without JavaScript.
  </p>
  <FormField label="Title" hint="As the agenda gives it.">
    <template #default="f">
      <input
        :id="f.id"
        value="Business Meeting"
        :aria-describedby="f.describedby"
      />
    </template>
  </FormField>
  <FormField
    label="Where can this be seen?"
    optional
    error="Enter a link starting with https://"
  >
    <template #default="f">
      <input
        :id="f.id"
        type="url"
        value="example.gov"
        :aria-invalid="f.invalid"
        :aria-describedby="f.describedby"
      />
    </template>
  </FormField>

  <h2>Notices</h2>
  <StatusNotice title="Thanks. Your suggestion was sent for review">
    <p>An admin will check it.</p>
  </StatusNotice>

  <h2>Corrections</h2>
  <CorrectionHistory
    time-zone="America/Los_Angeles"
    :corrections="[
      {
        field: 'location',
        before: 'City Hall',
        after: 'Public Services Building, Room 1',
        by: 'contributor',
        note: 'The county moved the meeting.',
        evidenceUrl: 'https://example.gov/notice',
        at: '2026-12-13T20:00:00Z',
      },
    ]"
  />

  <h2>Search matches</h2>
  <p>
    <HighlightedText
      :segments="[
        {
          text: 'Approval of an agreement for the Bull Run River ',
          match: false,
        },
        { text: 'Bridge', match: true },
        { text: ' Project', match: false },
      ]"
    />
  </p>

  <h2>Text</h2>
  <p>
    Body text uses <code>--text-base</code>, with lines no longer than
    <code>--measure</code>. Links and controls show a yellow focus highlight
    when reached by keyboard.
  </p>
</template>

<style scoped>
.date-entries {
  display: grid;
  gap: var(--space-2);
}

.ds-stat-tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  gap: var(--space-2);
}
</style>
