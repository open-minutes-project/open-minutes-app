<script setup lang="ts">
import type { AgendaEntry } from "~/components/AgendaList.vue";
const locale = useLocale();

const route = useRoute();

const { data: meeting } = await useFetch(
  () => `/api/meetings/${route.params.id}`,
);

if (!meeting.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Meeting not found",
    fatal: true,
  });
}

// IDs are permanent; the slug follows the current title and date. Send old or
// missing slugs to the canonical URL.
if (route.path !== meeting.value.path) {
  await navigateTo(
    { path: meeting.value.path, query: route.query },
    { redirectCode: 301, replace: true },
  );
}

const m = computed(() => meeting.value!);
const convening = computed(() => m.value.bodies[0]);
const date = computed(() =>
  formatMeetingDate(m.value.startAt, m.value.timeZone, locale),
);
const isPast = computed(() => new Date(m.value.startAt) < new Date());

useHead({
  title: () =>
    `${m.value.title}, ${date.value}${convening.value ? `: ${convening.value.name}` : ""}`,
});

const { siteUrl } = useRuntimeConfig().public;
const description = computed(() => {
  const who = convening.value ? `${convening.value.name}, ` : "";
  const what =
    m.value.transcripts.length > 0
      ? "Transcript, agenda and records"
      : "Agenda and records";
  return `${what} of the ${who}${m.value.title}, ${date.value}${m.value.location ? `, at ${m.value.location}` : ""}.`;
});
useSeoMeta({ description, ogDescription: description });

/** schema.org's word for each meeting status. */
const eventStatus = {
  scheduled: "EventScheduled",
  held: "EventScheduled",
  cancelled: "EventCancelled",
  rescheduled: "EventRescheduled",
} as const;

useStructuredData(() => ({
  "@type": "Event",
  name: convening.value
    ? `${convening.value.name}: ${m.value.title}`
    : m.value.title,
  description: description.value,
  url: `${siteUrl}${m.value.path}`,
  startDate: m.value.startAt,
  endDate: m.value.endAt ?? undefined,
  eventStatus: `https://schema.org/${eventStatus[m.value.status]}`,
  location: m.value.location
    ? { "@type": "Place", name: m.value.location, address: m.value.location }
    : undefined,
  organizer: m.value.bodies.map((b) => ({
    "@type": "GovernmentOrganization",
    name: b.name,
    url: `${siteUrl}${b.path}`,
  })),
  isAccessibleForFree: true,
}));

const details = computed(() => [
  {
    label: "When",
    value: formatMeetingTime(m.value.startAt, m.value.timeZone, locale),
  },
  { label: "Where", value: m.value.location },
  {
    label: "Official page",
    value: m.value.url ? "Meeting page" : null,
    href: m.value.url ?? undefined,
  },
]);

/** Transcripts shown in full, so not listed again among the records. */
const shownTranscripts = computed(
  () => new Set(m.value.transcripts.map((t) => t.artifactId)),
);

/** Meeting-level records, such as the agenda, minutes and video. */
const records = computed(() =>
  m.value.artifacts
    .filter(
      (a) =>
        !a.agendaItemId &&
        a.versions.length > 0 &&
        !shownTranscripts.value.has(a.id),
    )
    .map((a) => {
      const current = a.versions[0]!;
      const links = documentLinks(a.type, current);
      return {
        id: a.id,
        record: artifactLabel(a.type, current.stage),
        links,
        kind: recordLinkKind(a.type, current.mediaType, links.href),
        origin: a.origin ? transcriptOriginLabels[a.origin] : null,
        format: formatName(current.mediaType),
        retrieved: formatMeetingDate(
          current.link?.checkedAt ?? current.retrievedAt,
          m.value.timeZone,
          locale,
        ),
        versions: a.versions.length,
        earlier: a.versions.slice(1).map((v) => {
          const versionLinks = documentLinks(a.type, v);
          return {
            id: v.id,
            label: `${artifactLabel(a.type, v.stage)}, ${formatMeetingDate(v.retrievedAt, m.value.timeZone, locale)}`,
            links: versionLinks,
            kind: recordLinkKind(a.type, v.mediaType, versionLinks.href),
          };
        }),
      };
    }),
);

/** Agenda items nested under their sections, with their documents. */
const agenda = computed<AgendaEntry[]>(() => {
  const docs = Map.groupBy(
    m.value.artifacts.filter((a) => a.agendaItemId && a.versions.length > 0),
    (a) => a.agendaItemId,
  );
  const entries = new Map<string, AgendaEntry>();
  const bodies = new Map(
    m.value.agendaItems.map((i) => [i.id, i.body?.id ?? null]),
  );
  const parentBody = (id: string | null) => (id ? bodies.get(id) : null);
  const roots: AgendaEntry[] = [];
  for (const item of m.value.agendaItems) {
    const entry: AgendaEntry = {
      id: item.id,
      number: item.number,
      title: item.title,
      description: item.description,
      // A section's acting body covers its entries; tag only where it changes.
      body:
        item.body && item.body.id !== parentBody(item.parentId)
          ? item.body
          : null,
      matter: item.matter,
      documents: (docs.get(item.id) ?? []).map((a) => {
        const version = a.versions[0]!;
        const links = documentLinks(a.type, version);
        return {
          id: a.id,
          label: a.title ?? artifactLabel(a.type),
          links,
          kind: recordLinkKind(a.type, version.mediaType, links.href),
          format: formatName(version.mediaType),
        };
      }),
      children: [],
    };
    entries.set(item.id, entry);
    const parent = item.parentId ? entries.get(item.parentId) : undefined;
    (parent ? parent.children : roots).push(entry);
  }
  return roots;
});
</script>

<template>
  <template v-if="meeting">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: 'Places', to: '/jurisdictions' },
        ...(convening
          ? [
              {
                label: convening.jurisdiction.name,
                to: convening.jurisdiction.path,
              },
              { label: convening.name, to: convening.path },
            ]
          : []),
        { label: date },
      ]"
    />
    <PageHeading
      :title="`${meeting.title}, ${date}`"
      :caption="convening?.name"
    >
      <p>
        <MeetingStatusTag :status="meeting.status" :past="isPast" />
        <template v-if="meeting.closed">
          {{ " " }}<AppTag tone="red">Closed to the public</AppTag>
        </template>
      </p>
      <p v-if="meeting.rescheduledTo">
        Moved to
        <NuxtLink :to="meeting.rescheduledTo.path">{{
          formatMeetingTime(
            meeting.rescheduledTo.startAt,
            meeting.rescheduledTo.timeZone,
            locale,
          )
        }}</NuxtLink
        >.
      </p>
    </PageHeading>

    <ChangedNotice />

    <div class="meeting-layout">
      <div class="meeting-layout__main">
        <MeetingTranscript
          :transcripts="meeting.transcripts"
          :time-zone="meeting.timeZone"
          :status="meeting.transcript"
          :path="meeting.path"
        />

        <h2>Agenda</h2>
        <AgendaList v-if="agenda.length" :items="agenda" />
        <p v-else>No agenda items have been recorded for this meeting.</p>

        <PressCoverage :about="meeting.id" />
      </div>
      <aside class="meeting-layout__side" aria-label="About this meeting">
        <DetailList :items="details" />

        <h2>Other records</h2>
        <ul v-if="records.length" class="records" data-testid="records">
          <li v-for="row in records" :key="row.id">
            <DocumentLinks
              :links="row.links"
              :label="row.record"
              :format="row.format"
              :kind="row.kind"
            />
            <template v-if="row.origin">
              {{ " " }}<AppTag tone="yellow">{{ row.origin }}</AppTag>
            </template>
            <br />
            <span class="records__checked"
              >Last checked {{ row.retrieved }}</span
            >
            <details v-if="row.earlier.length" class="versions">
              <summary>
                {{ row.versions }} versions<span class="visually-hidden">
                  of {{ row.record }}</span
                >
              </summary>
              <ul>
                <li v-for="v in row.earlier" :key="v.id">
                  <DocumentLinks
                    :links="v.links"
                    :label="v.label"
                    :kind="v.kind"
                  />
                </li>
              </ul>
            </details>
          </li>
        </ul>
        <p v-else>No agenda, minutes or recording has been found yet.</p>

        <template v-if="meeting.bodies.length > 1">
          <h2>Meeting together</h2>
          <ul>
            <li v-for="body in meeting.bodies" :key="body.id">
              <NuxtLink :to="body.path">{{ body.name }}</NuxtLink>
              <span class="text-muted"> ({{ body.jurisdiction.name }})</span>
            </li>
          </ul>
        </template>

        <template v-if="meeting.closed">
          <h2>Why it was closed</h2>
          <ul v-if="meeting.closedAuthorities.length">
            <li v-for="(c, index) in meeting.closedAuthorities" :key="index">
              <template v-if="c.citation">
                <a
                  v-if="c.sourceUrl"
                  :href="c.sourceUrl"
                  rel="external noopener"
                  >{{ c.citation }}</a
                >
                <template v-else>{{ c.citation }}</template>: {{ c.label }}
              </template>
              <template v-else>{{ c.citedText }}</template>
            </li>
          </ul>
          <p v-else>The agenda didn't cite an authority.</p>
        </template>

        <CorrectionHistory
          :corrections="meeting.corrections"
          :time-zone="meeting.timeZone"
        />
        <ContributeLinks :about="meeting.id" kind="meeting" />
      </aside>
    </div>
  </template>
</template>

<style scoped>
/* The transcript first; the meeting's facts and other records beside it on
   wide screens, after it on narrow ones. */
.meeting-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0 var(--space-5);
}

.meeting-layout__main > :first-child :deep(h2:first-child) {
  margin-top: 0;
}

.meeting-layout__side :deep(h2) {
  margin-top: var(--space-3);
  font-size: var(--text-lg);
}

@media (min-width: 64rem) {
  .meeting-layout {
    grid-template-columns: minmax(0, 1fr) 21rem;
  }
}

.records {
  padding: 0;
  list-style: none;
}

.records > li {
  margin-bottom: var(--space-3);
}

.records__checked {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.versions {
  font-size: var(--text-sm);
}
</style>
