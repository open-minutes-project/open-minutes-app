<script setup lang="ts">
import type { AgendaEntry } from "~/components/AgendaList.vue";
import type { PlayRequest } from "~/components/RecordingPlayer.vue";
import type { MeetingView } from "~/utils/meeting-views";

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

const { offers } = useViewer();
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

const hasTranscript = computed(() => m.value.transcripts.length > 0);

const actions = useTemplateRef("actions");
const player = useTemplateRef("player");
const switcher = useTemplateRef("switcher");

/** The open view, or null until JavaScript runs. */
const view = ref<MeetingView | null>(null);
// YouTube doesn't allow playing out of sight, so every player pauses. It keeps
// its place, and waits to be started again.
watch(view, (now) => {
  // Without a transcript, the player is above the views and stays in sight.
  if (hasTranscript.value && now !== "transcript") player.value?.pause();
});

/** Opens the player from the play link, moving keyboard focus into it. */
async function playFromStart(): Promise<void> {
  if (!recording.value) return;
  if (hasTranscript.value) await switcher.value?.show("transcript");
  playing.value = { seconds: recording.value.start };
  await nextTick();
  await player.value?.focus();
}

/** Minutes and a recording are expected once a meeting has happened. */
const recordsExpected = computed(
  () =>
    m.value.status === "held" ||
    (m.value.status === "scheduled" && isPast.value),
);

const agendaStatus = computed(() =>
  agendaState(m.value.agendaItems.length, m.value.artifacts),
);

/** Transcripts shown in full, so not listed again among the records. */
const shownTranscripts = computed(
  () => new Set(m.value.transcripts.map((t) => t.artifactId)),
);

/** Meeting-level records, such as the agenda, minutes and video. */
const records = computed(() =>
  m.value.artifacts.filter(
    (a) =>
      !a.agendaItemId &&
      a.versions.length > 0 &&
      !shownTranscripts.value.has(a.id),
  ),
);

/** The parts of the page, and the one to open first. */
const shown = computed(() =>
  meetingViews({
    transcripts: m.value.transcripts.length,
    items: m.value.agendaItems.length,
    agenda: agendaStatus.value.kind !== "not_found",
    records: records.value.length,
  }),
);

useHead({
  link: () => [
    {
      rel: "alternate",
      type: "text/markdown",
      href: `/meetings/${m.value?.id}/record.md`,
    },
  ],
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
  const names = isNamedForBody(displayTitle, body?.name)
    ? [displayTitle, holder.value]
    : [holder.value, displayTitle];
  const who = names.filter(Boolean).join(", ");
  return `${changed.value ? `${changed.value}. ` : ""}${contentsOf(shown.value.views)}${who}, ${date.value}${location ? `, at ${location}` : ""}.`;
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
  startDate: machineStart(m.value),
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

/** What's expected but wasn't found, in one sentence. */
const missing = computed(() =>
  missingMeetingRecords(
    m.value.artifacts,
    recordsExpected.value,
    // Items are an agenda, whether or not its document was found.
    !changed.value && m.value.agendaItems.length === 0,
  ),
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

/** Agenda items whose discussion starts at a known time, to jump to. */
const timedItems = computed(() =>
  m.value.agendaItems.flatMap((item) => {
    const found = agendaItemStart(item.transcriptStart, m.value.transcripts);
    return found ? [Object.assign(found, { title: item.title })] : [];
  }),
);

/**
 * Follows an agenda item's transcript link in place: selects its transcript,
 * then moves to the paragraph, so the page doesn't reload.
 * @param event A click anywhere on the page.
 */
async function onClick(event: MouseEvent): Promise<void> {
  if (!isPlainClick(event)) return;
  const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
    "a[data-transcript-link]",
  );
  if (!link) return;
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
        title: a.title,
        type: artifactLabel(a.type),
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

/** The agenda document, linked while its items haven't been read. */
const agendaDoc = computed(() => {
  const id = agendaDocument(m.value.artifacts);
  const doc = m.value.artifacts.find((a) => a.id === id);
  return doc
    ? {
        label: artifactLabel(doc.type),
        links: documentLinks(doc.type, doc.versions[0]!),
      }
    : null;
});

onMounted(() => {
  document.addEventListener("click", onClick);
  onBeforeUnmount(() => document.removeEventListener("click", onClick));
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
    <div class="meeting-title">
      <PageHeading
        :title="`${meeting.displayTitle}, ${date}`"
        :caption="holder"
        caption-in-trail
      >
        <MeetingFacts :meeting="meeting" :past="isPast" />
      </PageHeading>
      <SaveMeeting
        :key="meeting.id"
        :meeting-id="meeting.id"
        :path="meeting.path"
        class="meeting-title__save"
      />
    </div>

    <ChangedNotice />
    <StatusNotice
      v-if="route.query.moment === 'gone'"
      title="The transcript has changed"
    >
      <p>The moment you saved can't be found in it any more.</p>
    </StatusNotice>

    <MeetingActions
      ref="actions"
      :artifacts="meeting.artifacts"
      :url="meeting.url"
      :expected="recordsExpected"
      :missing="missing"
      :missing-below="records.length > 0"
      :recording="recording"
      :playing="playing !== null"
      @play="playFromStart"
    />

    <MeetingCancelled
      v-if="meeting.status === 'cancelled'"
      :neighbors="meeting.neighbors"
    />
    <p v-else-if="!hasTranscript" data-testid="no-transcript">
      {{ missingTranscriptText(meeting.transcript) }}
    </p>
    <!-- Without a transcript to sit beside, the player is above the views. -->
    <div v-if="recording && !hasTranscript">
      <RecordingPlayer
        ref="player"
        :key="recording.artifactId"
        v-model:request="playing"
        :recording="recording"
        @closed="actions?.focusPlay()"
      />
    </div>

    <MeetingViews
      v-if="shown.first"
      ref="switcher"
      v-model:view="view"
      :views="shown.views"
      :first="shown.first"
    >
      <template #transcript>
        <MeetingTranscript
          v-model:selected="selectedTranscript"
          :transcripts="meeting.transcripts"
          :time-zone="meeting.timeZone"
          :path="meeting.path"
          :meeting-id="meeting.id"
          :find="String(route.query.find ?? '')"
          :playable="Boolean(spoken)"
          :playing="playing !== null"
          :items="timedItems"
          @play="playing = { seconds: $event / 1000 }"
        >
          <template #player>
            <RecordingPlayer
              v-if="recording"
              ref="player"
              :key="recording.artifactId"
              v-model:request="playing"
              :recording="recording"
              @closed="actions?.focusPlay()"
            />
          </template>
        </MeetingTranscript>
      </template>
      <template #agenda>
        <AgendaList
          v-if="agenda.length"
          :items="agenda"
          :reportable="offers('suggest:link')"
        />
        <template v-else>
          <p data-testid="agenda-state">{{ agendaStateText(agendaStatus) }}</p>
          <p v-if="agendaDoc">
            <DocumentLinks :links="agendaDoc.links" :label="agendaDoc.label" />
          </p>
        </template>
      </template>
      <template #records>
        <MeetingRecords
          :artifacts="records"
          :time-zone="meeting.timeZone"
          :missing="missing"
          :reportable="offers('suggest:link')"
        />
      </template>
    </MeetingViews>

    <PressCoverage :about="meeting.id" />
    <CorrectionHistory
      :corrections="meeting.corrections"
      :time-zone="meeting.timeZone"
    />
    <AdminControls :about="meeting.id" kind="meeting">
      <MeetingTranscriptionControl :meeting-id="meeting.id" />
    </AdminControls>
    <ContributeLinks :about="meeting.id" kind="meeting" />
  </template>
</template>

<style scoped>
.meeting-title {
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--space-3);
  align-items: flex-start;
  justify-content: space-between;
}

.meeting-title .page-heading {
  flex: 1 1 20rem;
  min-width: 0;
}

.meeting-title__save {
  margin-bottom: var(--space-3);
}

/* Kept short, so the transcript starts on a phone's first screen. */
@media (max-width: 36rem) {
  .meeting-title .page-heading,
  .meeting-title__save {
    margin-bottom: var(--space-2);
  }
}
</style>
