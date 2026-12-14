<script setup lang="ts">
import type { MeetingStatus } from "~/components/MeetingStatusTag.vue";
import type { TranscriptStatus } from "~/components/TranscriptStatusTag.vue";
import type { DocumentLinks } from "~/utils/document-links";
import { documentLinks } from "~/utils/document-links";
import type { RecordLinkKind } from "~/utils/labels";
import { recordLinkKind } from "~/utils/labels";

const transcriptStatuses: TranscriptStatus[] = [
  "official",
  "captions",
  "machine",
  "transcribing",
  "waiting",
  "unavailable",
  "no_recording",
  "upcoming",
  "not_held",
];

// Reference page for the shared components, and the fixture the automated
// accessibility checks run against. Not linked from the site.
useHead({
  title: "Design system",
  meta: [{ name: "robots", content: "noindex" }],
});

const columns = [
  { key: "date", label: "Date", mono: true },
  { key: "body", label: "Body" },
  { key: "status", label: "Status" },
  { key: "agenda", label: "Agenda" },
  { key: "items", label: "Agenda items", numeric: true },
];

const rows: {
  id: string;
  date: string;
  body: string;
  status: MeetingStatus;
  agendaUrl: string | null;
  agendaKind: RecordLinkKind;
  items: number;
}[] = [
  {
    id: "m1",
    date: "8 January 2027",
    body: "Board of County Commissioners",
    status: "scheduled",
    agendaUrl: "https://www.clackamas.us/meetings/bcc/business",
    agendaKind: recordLinkKind(
      "agenda",
      null,
      "https://www.clackamas.us/meetings/bcc/business",
    ),
    items: 14,
  },
  {
    id: "m2",
    date: "11 December 2026",
    body: "Planning Commission",
    status: "held",
    agendaUrl: "https://www.clackamas.us/meetings/planning",
    agendaKind: recordLinkKind(
      "agenda",
      null,
      "https://www.clackamas.us/meetings/planning",
    ),
    items: 6,
  },
  {
    id: "m3",
    date: "4 December 2026",
    body: "City Council",
    status: "cancelled",
    agendaUrl: null,
    agendaKind: "link",
    items: 0,
  },
  {
    id: "m4",
    date: "2 December 2026",
    body: "School Board",
    status: "rescheduled",
    agendaUrl: null,
    agendaKind: "link",
    items: 9,
  },
];

const recordLinkExamples: {
  id: string;
  label: string;
  format?: string;
  kind: RecordLinkKind;
  links: DocumentLinks;
}[] = [
  {
    id: "agenda-pdf",
    label: "Agenda",
    format: "PDF",
    kind: recordLinkKind(
      "agenda",
      "application/pdf",
      "https://www.clackamas.us/meetings/bcc/agenda.pdf",
    ),
    links: documentLinks("agenda", {
      sourceUrl: "https://www.clackamas.us/meetings/bcc/agenda.pdf",
      link: {
        status: "ok",
        finalUrl: null,
        archiveUrl:
          "https://web.archive.org/web/2026/https://www.clackamas.us/meetings/bcc/agenda.pdf",
      },
    }),
  },
  {
    id: "staff-report",
    label: "Staff report",
    kind: recordLinkKind(
      "attachment",
      null,
      "https://www.clackamas.us/meetings/bcc/staff-report.docx",
    ),
    links: documentLinks("attachment", {
      sourceUrl: "https://www.clackamas.us/meetings/bcc/staff-report.docx",
      link: null,
    }),
  },
  {
    id: "meeting-recording",
    label: "Meeting recording",
    kind: recordLinkKind(
      "video",
      null,
      "https://www.youtube.com/watch?v=removed",
    ),
    links: documentLinks("video", {
      sourceUrl: "https://www.youtube.com/watch?v=removed",
      link: {
        status: "broken",
        finalUrl: null,
        archiveUrl:
          "https://web.archive.org/web/2026/https://www.youtube.com/watch?v=removed",
      },
    }),
  },
  {
    id: "audio-recording",
    label: "Audio recording",
    format: "Audio",
    kind: recordLinkKind(
      "audio",
      "audio/mpeg; codecs=mp3",
      "https://www.clackamas.us/meetings/bcc/meeting.mp3",
    ),
    links: documentLinks("audio", {
      sourceUrl: "https://www.clackamas.us/meetings/bcc/meeting.mp3",
      link: null,
    }),
  },
  {
    id: "minutes-pdf",
    label: "Minutes",
    format: "PDF",
    kind: recordLinkKind(
      "minutes",
      "application/pdf",
      "https://www.clackamas.us/gone.pdf",
    ),
    links: documentLinks("minutes", {
      sourceUrl: "https://www.clackamas.us/gone.pdf",
      link: {
        status: "broken",
        finalUrl: null,
        archiveUrl:
          "https://web.archive.org/web/2026/https://www.clackamas.us/gone.pdf",
      },
    }),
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

  <h2>Meeting status tags</h2>
  <p>
    <MeetingStatusTag status="scheduled" />
    {{ " " }}
    <MeetingStatusTag status="held" />
    {{ " " }}
    <MeetingStatusTag status="cancelled" />
    {{ " " }}
    <MeetingStatusTag status="rescheduled" />
    {{ " " }}
    <MeetingStatusTag status="scheduled" past />
  </p>

  <h2>Transcript status tags</h2>
  <p>
    <template v-for="s in transcriptStatuses" :key="s">
      <TranscriptStatusTag :status="s" />{{ " " }}
    </template>
  </p>

  <h2>Coverage status</h2>
  <p>
    <CoverageStatus state="present" />
    {{ " " }}
    <CoverageStatus state="missing" level="expected" />
    {{ " " }}
    <CoverageStatus state="missing" level="required" />
    {{ " " }}
    <CoverageStatus state="pending" due="24 December 2026" />
    {{ " " }}
    <CoverageStatus state="not_expected" />
  </p>

  <h2>Import status tags</h2>
  <p>
    <ImportStatusTag status="running" />
    {{ " " }}
    <ImportStatusTag status="succeeded" />
    {{ " " }}
    <ImportStatusTag status="partial" />
    {{ " " }}
    <ImportStatusTag status="failed" />
  </p>

  <h2>Buttons</h2>
  <p>
    <button type="button" class="button">Primary action</button>
    {{ " " }}
    <button type="button" class="button button--secondary">
      Secondary action
    </button>
  </p>

  <h2>Links to external documents</h2>
  <ul>
    <li v-for="example in recordLinkExamples" :key="example.id">
      <DocumentLinks
        :label="example.label"
        :format="example.format"
        :kind="example.kind"
        :links="example.links"
      />
    </li>
    <li>
      <ExternalDocumentLink
        href="https://www.clackamas.us"
        label="County website"
      />
    </li>
  </ul>

  <h2>Tables</h2>
  <DataTable
    caption="Recent meetings"
    :columns="columns"
    :rows="rows"
    row-key="id"
    row-header="date"
  >
    <template #cell-status="{ row }">
      <MeetingStatusTag :status="row.status" />
    </template>
    <template #cell-agenda="{ row }">
      <ExternalDocumentLink
        v-if="row.agendaUrl"
        :href="row.agendaUrl"
        label="Agenda"
        :kind="row.agendaKind"
      />
      <span v-else class="text-muted">Not published</span>
    </template>
  </DataTable>

  <h2>Detail lists</h2>
  <DetailList
    :items="[
      {
        label: 'Jurisdiction',
        value: 'Clackamas County',
        to: '/jurisdictions',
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
        body: { name: 'Housing Authority', path: '/jurisdictions' },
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
                label: 'Staff report',
                links: documentLinks('attachment', {
                  sourceUrl: 'https://www.clackamas.us/meetings/bcc/business',
                  link: null,
                }),
                kind: recordLinkKind(
                  'attachment',
                  'application/pdf',
                  'https://www.clackamas.us/meetings/bcc/business',
                ),
                format: 'PDF',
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
        passages: [
          {
            start: 0,
            text: 'Good morning. This meeting will come to order.',
            href: 'https://www.youtube.com/watch?v=example&t=0s',
          },
          {
            start: 65000,
            text: 'Is there a motion? The motion carries.',
            href: 'https://www.youtube.com/watch?v=example&t=65s',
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
    News articles linked to a meeting, body or person, set apart from official
    records.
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
    Body text is 19 pixels on wider screens and 16 on phones, with lines kept
    under 70 characters.
    <a href="#main-content">Links are underlined</a> and show a yellow focus
    highlight when reached by keyboard.
  </p>
</template>
