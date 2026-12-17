<script setup lang="ts">
import type { DocumentLinks, LinkedVersion } from "~/utils/document-links";
import type { StatedArtifact } from "~/utils/record-states";

import type { TranscriptStatus } from "./TranscriptStatusTag.vue";

/** An artifact with what's needed to link its current version. */
export type OverviewArtifact = StatedArtifact & {
  versions: (LinkedVersion & {
    stage: string | null;
    mediaType: string | null;
  })[];
};

const props = defineProps<{
  artifacts: OverviewArtifact[];
  agendaItemCount: number;
  transcriptCount: number;
  transcriptStatus: TranscriptStatus;
  /** Whether minutes and a recording are expected by now. */
  expected: boolean;
}>();

/** One row of the summary: a record type, its state and where to find it. */
interface Row {
  label: string;
  text: string;
  /** A section of this page. */
  section?: { href: string; label: string };
  /** A document at its publisher. */
  document?: { links: DocumentLinks; label: string; format?: string };
}

/**
 * Links an artifact's current version.
 * @param id The artifact's ID.
 * @param label The link's text.
 * @returns The link, or undefined when it has no version.
 */
function documentRow(id: string, label: string): Row["document"] {
  const a = props.artifacts.find((x) => x.id === id);
  const current = a?.versions[0];
  if (!a || !current) return undefined;
  return {
    links: documentLinks(a.type, current),
    label,
    format: formatName(current.mediaType),
  };
}

const transcriptText: Partial<Record<TranscriptStatus, string>> = {
  upcoming: "After the meeting",
  not_held: "None, as the meeting wasn't held",
  transcribing: "Being transcribed now",
  waiting: "Waiting to be transcribed",
  unavailable: "The recording's audio can't be fetched yet",
  no_recording: "None yet, as no recording has been found",
};

const rows = computed<Row[]>(() => {
  const out: Row[] = [];
  const n = props.transcriptCount;
  out.push({
    label: "Transcript",
    text:
      n === 0
        ? (transcriptText[props.transcriptStatus] ?? "None yet")
        : n === 1
          ? "Available"
          : `${n} versions`,
    section:
      n > 0 ? { href: "#transcript", label: "Read the transcript" } : undefined,
  });
  const agenda = agendaState(props.agendaItemCount, props.artifacts);
  out.push({
    label: "Agenda",
    text: agendaStateText(agenda),
    section:
      agenda.kind === "items"
        ? { href: "#agenda", label: "See the agenda" }
        : undefined,
    document:
      agenda.kind === "unextracted"
        ? documentRow(agenda.artifactId, artifactLabel(agenda.type))
        : undefined,
  });
  for (const state of afterMeetingStates(props.artifacts, props.expected)) {
    out.push({
      label: state.label,
      text: state.text,
      document: state.artifactId
        ? documentRow(state.artifactId, state.label)
        : undefined,
    });
  }
  return out;
});
</script>

<template>
  <section class="meeting-overview" aria-labelledby="overview-heading">
    <h2 id="overview-heading">What's available</h2>
    <dl data-testid="record-summary">
      <div v-for="row in rows" :key="row.label" class="meeting-overview__row">
        <dt>{{ row.label }}</dt>
        <dd>
          {{ row.text }}
          <template v-if="row.section">
            <br /><a :href="row.section.href" data-reveal>{{
              row.section.label
            }}</a>
          </template>
          <template v-if="row.document">
            <br /><DocumentLinks
              :links="row.document.links"
              :label="row.document.label"
              :format="row.document.format"
            />
          </template>
        </dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.meeting-overview h2 {
  margin: var(--space-3) 0 var(--space-1);
  font-size: var(--text-base);
}

.meeting-overview dl {
  margin: 0;
  font-size: var(--text-sm);
}

/* Label beside value, like the meeting's facts above it. */
.meeting-overview__row {
  display: grid;
  grid-template-columns: 6.5rem minmax(0, 1fr);
  gap: var(--space-1);
  padding: 0.375rem 0;
  border-top: 1px solid var(--color-border);
}

.meeting-overview dt {
  color: var(--color-ink-muted);
  font-weight: var(--weight-label);
}

.meeting-overview dd {
  margin: 0;
}
</style>
