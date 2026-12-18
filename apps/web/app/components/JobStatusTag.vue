<script setup lang="ts">
import type { JobStatus } from "~/utils/admin-work";

import type { TagTone } from "./AppTag.vue";

/** A run's status; a queued or running run past its deadline shows as stuck. */
const props = defineProps<{ status: JobStatus; stuck?: boolean }>();

const display: Record<JobStatus, { label: string; tone: TagTone }> = {
  queued: { label: "Queued", tone: "gray" },
  running: { label: "Running", tone: "blue" },
  succeeded: { label: "Succeeded", tone: "green" },
  partial: { label: "Partly failed", tone: "yellow" },
  failed: { label: "Failed", tone: "red" },
  cancelled: { label: "Cancelled", tone: "gray" },
  paused: { label: "Paused", tone: "gray" },
};

const tag = computed(() =>
  props.stuck
    ? {
        label: props.status === "queued" ? "Stuck in the queue" : "Stuck",
        tone: "red" as const,
      }
    : display[props.status],
);
</script>

<template>
  <AppTag :tone="tag.tone">{{ tag.label }}</AppTag>
</template>
