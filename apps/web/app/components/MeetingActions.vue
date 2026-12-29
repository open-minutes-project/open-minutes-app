<script setup lang="ts">
import type { LinkedVersion } from "~/utils/document-links";
import type { StatedArtifact } from "~/utils/record-states";

import type { PlayableRecording } from "../../shared/utils/recordings";

/** An artifact with what's needed to link its current version. */
export type LinkedArtifact = StatedArtifact & {
  versions: (LinkedVersion & { stage: string | null })[];
};

/** One row of what a reader can do: play, or open a record. */
const props = defineProps<{
  artifacts: LinkedArtifact[];
  /** The meeting's page on its publisher's site. */
  url: string | null;
  /** Whether minutes and a recording are expected by now. */
  expected: boolean;
  /** What's expected but wasn't found, from `missingMeetingRecords`. */
  missing: string | null;
  /** A recording that can play here. */
  recording?: PlayableRecording;
  /** The player is open, so there's nothing to start. */
  playing: boolean;
  /** The records view says what's missing on phones, to save room here. */
  missingBelow: boolean;
}>();

const emit = defineEmits<{ play: [] }>();

const opener = useTemplateRef<HTMLAnchorElement>("opener");

/** Returns keyboard focus to the play link after the player closes. */
function focusPlay(): void {
  opener.value?.focus();
}
defineExpose({ focusPlay });

const after = computed(() =>
  afterMeetingStates(props.artifacts, props.expected),
);
/** The agenda, the minutes, and a recording that can't play here. */
const documents = computed(() => {
  const ids = [
    agendaDocument(props.artifacts),
    ...after.value
      .filter((s) => s.label !== "Recording" || !props.recording)
      .map((s) => s.artifactId),
  ];
  return props.artifacts
    .filter((a) => ids.includes(a.id))
    .toSorted((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    .map((a) => ({
      id: a.id,
      label: artifactLabel(a.type, a.versions[0]!.stage),
      links: documentLinks(a.type, a.versions[0]!),
    }));
});

/** Every link goes to one site, so only the last names it. */
const oneSite = computed(
  () =>
    props.url !== null &&
    sharedSite([...documents.value.map((d) => d.links.href), props.url]) !==
      null,
);

/**
 * Asks for the player, unless the link is being opened elsewhere.
 * @param event The click.
 */
function play(event: MouseEvent): void {
  if (!isPlainClick(event)) return;
  event.preventDefault();
  emit("play");
}
</script>

<template>
  <div
    v-if="recording || documents.length || url || missing"
    class="meeting-actions"
    data-testid="meeting-actions"
  >
    <template v-if="recording">
      <!-- Until someone asks to play it, this is only a link, and nothing
           loads from the publisher. Without JavaScript it opens there. -->
      <a
        v-if="!playing"
        ref="opener"
        :href="recording.href"
        class="button"
        rel="external noopener"
        @click="play"
        ><span aria-hidden="true">▶</span> Play the recording</a
      >
      <NuxtLink to="/privacy#recordings" class="side-link"
        >How recordings play</NuxtLink
      >
    </template>
    <DocumentLinks
      v-for="doc in documents"
      :key="doc.id"
      :links="doc.links"
      :label="doc.label"
      :site-named="oneSite"
    />
    <ExternalDocumentLink v-if="url" :href="url" label="Meeting page" />
    <span
      v-if="missing"
      class="meeting-actions__missing"
      :class="{ 'meeting-actions__missing--below': missingBelow }"
      >{{ missing }}</span
    >
  </div>
</template>

<style scoped>
.meeting-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  align-items: center;
  margin-bottom: var(--space-3);
  font-size: var(--text-sm);
}

.meeting-actions__missing {
  color: var(--color-ink-muted);
}

@media (max-width: 36rem) {
  .meeting-actions {
    margin-bottom: var(--space-2);
  }

  .meeting-actions__missing--below {
    display: none;
  }
}
</style>
