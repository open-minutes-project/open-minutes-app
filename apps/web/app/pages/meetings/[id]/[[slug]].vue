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
      return {
        id: a.id,
        record: artifactLabel(a.type, current.stage),
        links: documentLinks(a.type, current),
        origin: a.origin ? transcriptOriginLabels[a.origin] : null,
        format: formatName(current.mediaType),
        retrieved: formatMeetingDate(
          current.link?.checkedAt ?? current.retrievedAt,
          m.value.timeZone,
          locale,
        ),
        versions: a.versions.length,
        earlier: a.versions.slice(1).map((v) => ({
          id: v.id,
          label: `${artifactLabel(a.type, v.stage)}, ${formatMeetingDate(v.retrievedAt, m.value.timeZone, locale)}`,
          links: documentLinks(a.type, v),
        })),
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
      documents: (docs.get(item.id) ?? []).map((a) => ({
        id: a.id,
        label: a.title ?? artifactLabel(a.type),
        links: documentLinks(a.type, a.versions[0]!),
        format: formatName(a.versions[0]!.mediaType),
      })),
      children: [],
    };
    entries.set(item.id, entry);
    const parent = item.parentId ? entries.get(item.parentId) : undefined;
    (parent ? parent.children : roots).push(entry);
  }
  return roots;
});

/**
 * Opens the collapsed section holding an element, so a link to an agenda item
 * or a section from the bar lands on something visible.
 * @param hash A URL fragment, such as "#agenda".
 */
function reveal(hash: string): void {
  const id = decodeURIComponent(hash.slice(1));
  const el = id ? document.querySelector(`#${CSS.escape(id)}`) : null;
  const section = el?.closest("details");
  if (!el || !section || section.open) return;
  section.open = true;
  el.scrollIntoView({ block: "start" });
}

onMounted(() => {
  // Wide screens have room for the agenda and records beside the transcript.
  if (matchMedia("(min-width: 64rem)").matches) {
    for (const d of document.querySelectorAll<HTMLDetailsElement>(
      ".meeting-layout__side details.meeting-section",
    )) {
      d.open = true;
    }
  }
  reveal(location.hash);
  const onHash = () => reveal(location.hash);
  window.addEventListener("hashchange", onHash);
  onBeforeUnmount(() => window.removeEventListener("hashchange", onHash));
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

    <!-- On phones the sections are far apart, so this bar stays in reach. -->
    <nav class="meeting-sections" aria-label="Sections of this meeting">
      <ul>
        <li><a href="#transcript">Transcript</a></li>
        <li>
          <a href="#agenda" @click="reveal('#agenda')"
            >Agenda<span v-if="meeting.agendaItems.length" class="count">
              {{ meeting.agendaItems.length }}</span
            ></a
          >
        </li>
        <li>
          <a href="#records" @click="reveal('#records')"
            >Records<span v-if="records.length" class="count">
              {{ records.length }}</span
            ></a
          >
        </li>
        <li><a href="#top">Top</a></li>
      </ul>
    </nav>

    <div class="meeting-layout">
      <aside class="meeting-layout__side" aria-label="About this meeting">
        <DetailList :items="details" />

        <template v-if="meeting.bodies.length > 1">
          <h2>Meeting together</h2>
          <ul class="together">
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

        <!-- Collapsed on phones so the transcript starts near the top; opened
             on wide screens, where they sit beside it. -->
        <details id="agenda" class="meeting-section">
          <summary>
            <h2>Agenda</h2>
            <span class="meeting-section__count">{{
              meeting.agendaItems.length === 1
                ? "1 item"
                : `${meeting.agendaItems.length} items`
            }}</span>
          </summary>
          <AgendaList v-if="agenda.length" :items="agenda" />
          <p v-else>No agenda items have been recorded for this meeting.</p>
        </details>

        <details id="records" class="meeting-section">
          <summary>
            <h2>Other records</h2>
            <span class="meeting-section__count">{{ records.length }}</span>
          </summary>
          <ul v-if="records.length" class="records" data-testid="records">
            <li v-for="row in records" :key="row.id">
              <DocumentLinks
                :links="row.links"
                :label="row.record"
                :format="row.format"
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
                    <DocumentLinks :links="v.links" :label="v.label" />
                  </li>
                </ul>
              </details>
            </li>
          </ul>
          <p v-else>No agenda, minutes or recording has been found yet.</p>
        </details>
      </aside>

      <div class="meeting-layout__main">
        <MeetingTranscript
          :transcripts="meeting.transcripts"
          :time-zone="meeting.timeZone"
          :status="meeting.transcript"
          :path="meeting.path"
          :find="String(route.query.find ?? '')"
        />
      </div>

      <div class="meeting-layout__after">
        <PressCoverage :about="meeting.id" />
        <CorrectionHistory
          :corrections="meeting.corrections"
          :time-zone="meeting.timeZone"
        />
        <AdminControls :about="meeting.id" kind="meeting">
          <MeetingTranscriptionControl :meeting-id="meeting.id" />
        </AdminControls>
        <ContributeLinks :about="meeting.id" kind="meeting" />
      </div>
    </div>
  </template>
</template>

<style scoped>
/* Phones: the meeting's facts, then the agenda and records collapsed, then the
   transcript. Wide screens: the transcript, with the facts, agenda and
   records in a column beside it that stays in view while reading. */
.meeting-layout {
  display: grid;
  grid-template-areas: "side" "main" "after";
  grid-template-columns: minmax(0, 1fr);
  gap: 0 var(--space-5);
}

.meeting-layout__side {
  grid-area: side;
}

.meeting-layout__main {
  grid-area: main;
}

.meeting-layout__after {
  grid-area: after;
}

.meeting-layout__main > :first-child :deep(h2:first-child) {
  margin-top: var(--space-3);
}

.meeting-layout__side h2 {
  margin-top: var(--space-3);
  font-size: var(--text-lg);
}

@media (min-width: 64rem) {
  .meeting-layout {
    grid-template-areas: "main side" "after side";
    grid-template-columns: minmax(0, 1fr) 22rem;
  }

  .meeting-layout__main > :first-child :deep(h2:first-child) {
    margin-top: 0;
  }

  .meeting-layout__side {
    position: sticky;
    top: 0;
    align-self: start;
    max-height: 100vh;
    padding: 0 var(--space-1) var(--space-3) 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .meeting-sections {
    display: none;
  }
}

/* The section bar: a row of links that sticks to the top of a phone screen. */
.meeting-sections {
  position: sticky;
  z-index: 2;
  top: 0;
  margin: 0 calc(-1 * var(--page-gutter)) var(--space-2);
  padding: 0 var(--page-gutter);
  border-bottom: var(--border-strong);
  background: var(--color-canvas);
}

.meeting-sections ul {
  display: flex;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.meeting-sections li:last-child {
  margin-left: auto;
}

.meeting-sections a {
  display: inline-block;
  padding: 0.625rem 0;
  font-size: var(--text-sm);
  font-weight: 800;
  text-decoration: none;
}

.meeting-sections .count {
  margin-left: 0.25em;
  color: var(--color-ink-muted);
  font-weight: 400;
}

/* The meeting's facts as short rows, label beside value, so they take a few
   lines rather than a screen. */
.meeting-layout__side :deep(.detail-list) {
  margin-bottom: 0;
  font-size: var(--text-sm);
}

.meeting-layout__side :deep(.detail-list__row) {
  grid-template-columns: 6.5rem minmax(0, 1fr);
  gap: var(--space-1);
  padding: 0.5rem var(--space-2);
}

.meeting-layout__side :deep(.detail-list dt) {
  line-height: inherit;
}

.together {
  padding-left: var(--space-3);
  font-size: var(--text-sm);
}

/* A collapsible section whose heading is the toggle. */
.meeting-section {
  margin-top: var(--space-3);
  border-top: var(--border-strong);
  scroll-margin-top: 3rem;
}

.meeting-section > summary {
  display: flex;
  gap: var(--space-1);
  align-items: baseline;
  padding: var(--space-1) 0;
  cursor: pointer;
}

.meeting-section > summary::before {
  content: "▸";
  width: 1ch;
  font-weight: 800;
}

.meeting-section[open] > summary::before {
  content: "▾";
}

.meeting-section > summary::-webkit-details-marker {
  display: none;
}

.meeting-section > summary {
  list-style: none;
}

.meeting-section > summary h2 {
  margin: 0;
  font-size: var(--text-lg);
}

.meeting-section__count {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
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
