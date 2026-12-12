<script setup lang="ts">
import type { TagTone } from "./AppTag.vue";

/** Meeting status, as defined in GLOSSARY.md. */
export type MeetingStatus = "scheduled" | "held" | "cancelled" | "rescheduled";

const props = defineProps<{ status: MeetingStatus }>();

const display: Record<MeetingStatus, { label: string; tone: TagTone }> = {
  scheduled: { label: "Scheduled", tone: "blue" },
  held: { label: "Held", tone: "green" },
  cancelled: { label: "Cancelled", tone: "red" },
  rescheduled: { label: "Rescheduled", tone: "yellow" },
};

const tag = computed(() => display[props.status]);
</script>

<template>
  <AppTag :tone="tag.tone">{{ tag.label }}</AppTag>
</template>
