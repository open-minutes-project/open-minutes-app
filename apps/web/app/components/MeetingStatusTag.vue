<script setup lang="ts">
import type { TagTone } from "./AppTag.vue";

/** Meeting status, as defined in GLOSSARY.md. */
export type MeetingStatus = "scheduled" | "held" | "cancelled" | "rescheduled";

const props = defineProps<{
  status: MeetingStatus;
  /**
   * The meeting's start has passed. A past meeting that's still scheduled is
   * never assumed held (ADR 0003): it shows that there's no record of it.
   */
  past?: boolean;
}>();

const display: Record<MeetingStatus, { label: string; tone: TagTone }> = {
  scheduled: { label: "Scheduled", tone: "blue" },
  held: { label: "Held", tone: "green" },
  cancelled: { label: "Cancelled", tone: "red" },
  rescheduled: { label: "Rescheduled", tone: "yellow" },
};

const tag = computed(() =>
  props.status === "scheduled" && props.past
    ? { label: "Not confirmed as held", tone: "gray" as const }
    : display[props.status],
);
</script>

<template>
  <AppTag :tone="tag.tone">{{ tag.label }}</AppTag>
</template>
