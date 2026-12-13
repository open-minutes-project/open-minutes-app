<script setup lang="ts">
import type { AgendaEntry } from "~/components/AgendaList.vue";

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
  await navigateTo(meeting.value.path, { redirectCode: 301, replace: true });
}

const m = computed(() => meeting.value!);
const convening = computed(() => m.value.bodies[0]);
const date = computed(() =>
  formatMeetingDate(m.value.startAt, m.value.timeZone),
);
const isPast = computed(() => new Date(m.value.startAt) < new Date());

useHead({
  title: () =>
    `${m.value.title}, ${date.value}${convening.value ? `: ${convening.value.name}` : ""}`,
});

const details = computed(() => [
  {
    label: "When",
    value: formatMeetingTime(m.value.startAt, m.value.timeZone),
  },
  { label: "Where", value: m.value.location },
  {
    label: "Source",
    value: m.value.url ? "Meeting page" : null,
    href: m.value.url ?? undefined,
  },
]);

/**
 * The saved copy of a version, if one is kept (#21).
 * @param version The version.
 * @param version.id Its ID.
 * @param version.cached Whether a copy is kept.
 * @returns Its URL on this site, or null.
 */
function copyHref(version: { id: string; cached: boolean }): string | null {
  return version.cached ? `/documents/${version.id}` : null;
}

/** Meeting-level records, such as the agenda, minutes and video. */
const records = computed(() =>
  m.value.artifacts
    .filter((a) => !a.agendaItemId && a.versions.length > 0)
    .map((a) => {
      const current = a.versions[0]!;
      return {
        id: a.id,
        record: artifactLabel(a.type, current.stage),
        origin: a.origin ? transcriptOriginLabels[a.origin] : null,
        href: current.sourceUrl,
        copyHref: copyHref(current),
        format: formatName(current.mediaType),
        retrieved: formatMeetingDate(current.retrievedAt, m.value.timeZone),
        versions: a.versions.length,
        earlier: a.versions.slice(1).map((v) => ({
          id: v.id,
          label: `${artifactLabel(a.type, v.stage)}, ${formatMeetingDate(v.retrievedAt, m.value.timeZone)}`,
          href: v.sourceUrl,
          copyHref: copyHref(v),
        })),
      };
    }),
);

const recordColumns = [
  { key: "record", label: "Record" },
  { key: "retrieved", label: "Last checked" },
  { key: "versions", label: "Versions", numeric: true },
];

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
        href: a.versions[0]!.sourceUrl,
        copyHref: copyHref(a.versions[0]!) ?? undefined,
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
</script>

<template>
  <template v-if="meeting">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: 'Jurisdictions', to: '/jurisdictions' },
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
          {{ " " }}<AppTag tone="red">Closed session</AppTag>
        </template>
      </p>
      <p v-if="meeting.rescheduledTo">
        Moved to
        <NuxtLink :to="meeting.rescheduledTo.path">{{
          formatMeetingTime(
            meeting.rescheduledTo.startAt,
            meeting.rescheduledTo.timeZone,
          )
        }}</NuxtLink
        >.
      </p>
    </PageHeading>

    <DetailList :items="details" />

    <template v-if="meeting.bodies.length > 1">
      <h2>Bodies meeting jointly</h2>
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
            <a v-if="c.sourceUrl" :href="c.sourceUrl" rel="external noopener">{{
              c.citation
            }}</a>
            <template v-else>{{ c.citation }}</template>: {{ c.label }}
          </template>
          <template v-else>{{ c.citedText }}</template>
        </li>
      </ul>
      <p v-else>The agenda didn't cite an authority.</p>
    </template>

    <DataTable
      v-if="records.length"
      caption="Records"
      :columns="recordColumns"
      :rows="records"
      row-key="id"
      row-header="record"
    >
      <template #cell-record="{ row }">
        <ExternalDocumentLink
          :href="row.href"
          :label="row.record"
          :format="row.format"
        />
        <template v-if="row.copyHref">
          <br /><SavedCopyLink :href="row.copyHref" :label="row.record" />
        </template>
        <template v-if="row.origin">
          <br /><AppTag tone="yellow">{{ row.origin }}</AppTag>
          <NuxtLink :to="`/meetings/${meeting.id}/transcript`"
            >Read the transcript</NuxtLink
          >
        </template>
      </template>
      <template #cell-versions="{ row }">
        <template v-if="row.earlier.length === 0">1</template>
        <details v-else class="versions">
          <summary>
            {{ row.versions }}
            <span class="visually-hidden">versions of {{ row.record }}</span>
          </summary>
          <p>Earlier versions:</p>
          <ul>
            <li v-for="v in row.earlier" :key="v.id">
              <ExternalDocumentLink :href="v.href" :label="v.label" />
              <template v-if="v.copyHref">
                <br /><SavedCopyLink :href="v.copyHref" :label="v.label" />
              </template>
            </li>
          </ul>
        </details>
      </template>
    </DataTable>
    <template v-else>
      <h2>Records</h2>
      <p>No agenda, minutes or recording has been found yet.</p>
    </template>

    <h2>Agenda</h2>
    <AgendaList v-if="agenda.length" :items="agenda" />
    <p v-else>No agenda items have been recorded for this meeting.</p>

    <PressCoverage :about="meeting.id" />
  </template>
</template>

<style scoped>
.versions > :not(summary) {
  min-width: 16rem;
  text-align: left;
}
</style>
