<script setup lang="ts">
import type { AgendaEntry } from "~/components/AgendaList.vue";
import type { PlayRequest } from "~/components/RecordingPlayer.vue";

const locale = useLocale();

const route = useRoute();

const { data: meeting, error: failed } = await useFetch(
  () => `/api/meetings/${route.params.id}`,
);

if (!meeting.value) {
  throw createError(pageError(failed.value, "Meeting not found"));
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
const holder = computed(() => heldBy(m.value.displayTitle, convening.value));
const date = computed(() =>
  formatMeetingDate(m.value.startAt, m.value.timeZone, locale),
);
const isPast = computed(() => new Date(m.value.startAt) < new Date());

/** The transcript being read, by artifact ID (`?transcript=`). */
const selectedTranscript = ref(
  typeof route.query.transcript === "string"
    ? route.query.transcript
    : undefined,
);

/** The recording the transcript being read was made from, if it can play. */
const spoken = computed(() =>
  transcriptRecording(
    m.value.recordings,
    pickTranscript(m.value.transcripts, selectedTranscript.value)?.youtubeId,
  ),
);

/** The recording to offer: the transcript's, or else the first. */
const recording = computed(() => spoken.value ?? m.value.recordings[0]);

/** The moment being played, or null while the player is closed. */
const playing = ref<PlayRequest | null>(null);
watch(
  () => recording.value?.artifactId,
  () => {
    playing.value = null;
  },
);

/** Minutes and a recording are expected once a meeting has happened. */
const recordsExpected = computed(
  () =>
    m.value.status === "held" ||
    (m.value.status === "scheduled" && isPast.value),
);

const agendaStatus = computed(() =>
  agendaState(m.value.agendaItems.length, m.value.artifacts),
);

useHead({
  title: () =>
    `${m.value.displayTitle}, ${date.value}${holder.value ? `: ${holder.value}` : ""}`,
});

/** Said first in link previews, since the date shared may not go ahead. */
const changed = computed(() =>
  m.value.status === "cancelled" || m.value.status === "rescheduled"
    ? meetingStatusDisplay(m.value.status, isPast.value, "page")?.label
    : undefined,
);

const { siteUrl } = useRuntimeConfig().public;
const description = computed(() => {
  const { displayTitle, location } = m.value;
  const body = convening.value;
  // The body leads, unless the title already names it.
  const names =
    displayTitle === body?.name
      ? [displayTitle, holder.value]
      : [holder.value, displayTitle];
  const who = names.filter(Boolean).join(", ");
  const what =
    m.value.transcripts.length > 0
      ? "Transcript, agenda and records"
      : "Agenda and records";
  return `${changed.value ? `${changed.value}. ` : ""}${what} of the ${who}, ${date.value}${location ? `, at ${location}` : ""}.`;
});
useSeoMeta({
  description,
  ogTitle: () => (changed.value ? `${changed.value}: %s` : "%s"),
  ogDescription: description,
});

/** schema.org's word for each meeting status. */
const eventStatus = {
  scheduled: "EventScheduled",
  held: "EventScheduled",
  cancelled: "EventCancelled",
  rescheduled: "EventRescheduled",
} as const;

useStructuredData(() => ({
  "@type": "Event",
  name: holder.value
    ? `${holder.value}: ${m.value.displayTitle}`
    : m.value.displayTitle,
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

/**
 * The link from an agenda item to where its discussion starts, when that's
 * known and the transcript still reaches it.
 * @param start The item's stored transcript and offset.
 * @returns The link, or null.
 */
function startLink(
  start: { artifactId: string; offset: number } | null,
): AgendaEntry["start"] {
  const found = agendaItemStart(start, m.value.transcripts);
  if (!found) return null;
  return {
    href: passageHref(m.value.path, found.artifactId, found.passage),
    label: formatOffset(found.offset),
    artifactId: found.artifactId,
    anchor: passageAnchor(found.artifactId, found.passage),
  };
}

/**
 * Follows an agenda item's transcript link in place: selects its transcript,
 * then moves to the paragraph, so the page doesn't reload.
 * @param event A click anywhere on the page.
 */
async function onClick(event: MouseEvent): Promise<void> {
  if (!isPlainClick(event)) return;
  const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
    "a[data-transcript-link], a[data-reveal]",
  );
  if (!link) return;
  if (link.dataset.reveal !== undefined) {
    reveal(link.hash);
    return;
  }
  event.preventDefault();
  selectedTranscript.value = link.dataset.artifact;
  await nextTick();
  const url = new URL(link.href);
  history.replaceState(history.state, "", url.pathname + url.search);
  location.hash = link.dataset.anchor ?? "transcript";
}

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
      start: startLink(item.transcriptStart),
      documents: (docs.get(item.id) ?? []).map((a) => ({
        id: a.id,
        label: a.title ?? artifactLabel(a.type),
        links: documentLinks(a.type, a.versions[0]!),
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
  document.addEventListener("click", onClick);
  onBeforeUnmount(() => document.removeEventListener("click", onClick));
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
        { label: 'Bodies', to: '/find?show=bodies' },
        ...(convening
          ? [
              {
                label: bodyWithPlace(
                  convening.name,
                  convening.jurisdiction.name,
                ),
                to: convening.path,
              },
            ]
          : []),
        { label: date },
      ]"
    />
    <PageHeading :title="`${meeting.displayTitle}, ${date}`" :caption="holder">
      <p>
        <MeetingStatusTag
          :status="meeting.status"
          :past="isPast"
          place="page"
        />
        <template v-if="meeting.closed">
          {{ " " }}<AppTag tone="red">Closed to the public</AppTag>
        </template>
      </p>
      <p v-if="meeting.notice">
        The publisher's notice: “{{ meeting.notice }}”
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

        <MeetingOverview
          :artifacts="meeting.artifacts"
          :agenda-item-count="meeting.agendaItems.length"
          :transcript-count="meeting.transcripts.length"
          :transcript-status="meeting.transcript"
          :expected="recordsExpected"
        />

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
              agendaStatus.kind === "items"
                ? agendaStateText(agendaStatus)
                : agendaStatus.kind === "unextracted"
                  ? "Items not extracted"
                  : "None found yet"
            }}</span>
          </summary>
          <AgendaList v-if="agenda.length" :items="agenda" />
          <p v-else data-testid="agenda-state">
            {{ agendaStateText(agendaStatus) }}
            <template v-if="agendaStatus.kind === 'unextracted'">
              It's listed under Other records.
            </template>
          </p>
        </details>

        <details id="records" class="meeting-section">
          <summary>
            <h2>Other records</h2>
            <span class="meeting-section__count">{{ records.length }}</span>
          </summary>
          <ul
            v-if="records.length"
            class="record-list records"
            role="list"
            data-testid="records"
          >
            <li v-for="row in records" :key="row.id">
              <DocumentLinks :links="row.links" :label="row.record" />
              <template v-if="row.origin">
                <span class="text-muted"> ({{ row.origin }})</span>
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
                <ul class="record-list" role="list">
                  <li v-for="v in row.earlier" :key="v.id">
                    <DocumentLinks :links="v.links" :label="v.label" />
                  </li>
                </ul>
              </details>
            </li>
          </ul>
          <p v-else>
            No agenda, minutes or recording has been found in the sources we
            track yet.
          </p>
        </details>
      </aside>

      <div
        class="meeting-layout__main"
        :class="{ 'meeting-layout__main--playing': playing }"
      >
        <RecordingPlayer
          v-if="recording"
          :key="recording.artifactId"
          v-model:request="playing"
          :recording="recording"
        />
        <MeetingTranscript
          v-model:selected="selectedTranscript"
          :transcripts="meeting.transcripts"
          :time-zone="meeting.timeZone"
          :status="meeting.transcript"
          :path="meeting.path"
          :find="String(route.query.find ?? '')"
          :playable="Boolean(spoken)"
          @play="playing = { seconds: $event / 1000 }"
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

/* Paragraphs jumped to land below the open player. */
.meeting-layout__main--playing {
  --recording-height: 18.5rem;
}

@media (max-height: 32rem) {
  .meeting-layout__main--playing {
    --recording-height: 0rem;
  }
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
  font-weight: var(--weight-strong);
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

/* 2.5rem tall, so it's an easy target beside the links around it. */
.meeting-section > summary {
  display: flex;
  gap: var(--space-1);
  align-items: center;
  min-height: 2.5rem;
  padding: 0.25rem 0;
  cursor: pointer;
}

.meeting-section > summary::before {
  content: "▸";
  width: 1ch;
  font-weight: var(--weight-strong);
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

/* Leaves room between the toggle and the first link (target spacing). */
.records {
  margin-top: var(--space-1);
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
