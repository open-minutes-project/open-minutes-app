<script setup lang="ts">
import type { StatusPlace } from "~/utils/status-looks";

/** Whether a meeting has a transcript, or why not (`TranscriptStatus`). */
export type TranscriptStatus =
  | "official"
  | "captions"
  | "machine"
  | "transcribing"
  | "waiting"
  | "unavailable"
  | "no_recording"
  | "upcoming"
  | "not_held";

const props = withDefaults(
  defineProps<{
    status: TranscriptStatus;
    /** Shows nothing where the list or the page's own sentence covers it. */
    place?: StatusPlace;
  }>(),
  { place: "list" },
);

const shown = computed(() =>
  transcriptStatusDisplay(props.status, props.place),
);
</script>

<template>
  <StatusLabel v-if="shown" :look="shown.look">{{ shown.label }}</StatusLabel>
</template>
