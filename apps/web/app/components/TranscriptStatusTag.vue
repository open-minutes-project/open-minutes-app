<script setup lang="ts">
import type { TagTone } from "./AppTag.vue";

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

const props = defineProps<{ status: TranscriptStatus }>();

const display: Record<TranscriptStatus, { label: string; tone: TagTone }> = {
  official: { label: "Official transcript", tone: "green" },
  captions: { label: "Automatic captions", tone: "green" },
  machine: { label: "Computer transcript", tone: "green" },
  transcribing: { label: "Transcribing now", tone: "blue" },
  waiting: { label: "Waiting to be transcribed", tone: "yellow" },
  unavailable: { label: "Audio not available", tone: "gray" },
  no_recording: { label: "No recording found", tone: "gray" },
  upcoming: { label: "After the meeting", tone: "gray" },
  not_held: { label: "Not held", tone: "gray" },
};

const tag = computed(() => display[props.status]);
</script>

<template>
  <AppTag :tone="tag.tone">{{ tag.label }}</AppTag>
</template>
