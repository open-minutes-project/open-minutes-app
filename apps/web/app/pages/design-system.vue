<script setup lang="ts">
import type { MeetingStatus } from "~/components/MeetingStatusTag.vue";

// Reference page for the shared components, and the fixture the automated
// accessibility checks run against. Not linked from the site.
useHead({
  title: "Design system",
  meta: [{ name: "robots", content: "noindex" }],
});

const columns = [
  { key: "date", label: "Date" },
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
  <PageHeading title="Design system" caption="Public Meetings">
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
  </p>

  <h2>Links to external documents</h2>
  <ul>
    <li>
      <ExternalDocumentLink
        href="https://www.clackamas.us/meetings/bcc/business"
        label="Agenda"
        format="PDF"
      />
    </li>
    <li>
      <ExternalDocumentLink
        href="https://www.youtube.com/@ClackamasCounty"
        label="Recording"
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

  <h2>Text</h2>
  <p>
    Body text is 19 pixels on wider screens and 16 on phones, with lines kept
    under 70 characters.
    <a href="#main-content">Links are underlined</a> and show a yellow focus
    highlight when reached by keyboard.
  </p>
</template>
