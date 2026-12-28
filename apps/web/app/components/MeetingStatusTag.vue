<script setup lang="ts">
import type { StatusPlace } from "~/utils/status-looks";

/** Meeting status, as defined in GLOSSARY.md. */
export type MeetingStatus = "scheduled" | "held" | "cancelled" | "rescheduled";

const props = withDefaults(
  defineProps<{
    status: MeetingStatus;
    /**
     * The meeting's start has passed. A past meeting that's still scheduled is
     * never assumed held (ADR 0003): it shows that there's no record of it.
     */
    past?: boolean;
    /** Lists show only the exceptions; a meeting's page shows every status. */
    place?: StatusPlace;
  }>(),
  { place: "list" },
);

const shown = computed(() =>
  meetingStatusDisplay(props.status, props.past, props.place),
);
</script>

<template>
  <StatusLabel v-if="shown" :look="shown.look">{{ shown.label }}</StatusLabel>
</template>
