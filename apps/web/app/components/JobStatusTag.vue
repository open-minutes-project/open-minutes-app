<script setup lang="ts">
import type { JobStatus } from "~/utils/admin-work";
import type { StatusLook } from "~/utils/status-looks";

/** A run's status; a queued or running run past its deadline shows as stuck. */
const props = defineProps<{ status: JobStatus; stuck?: boolean }>();

const display: Record<JobStatus, { label: string; look: StatusLook }> = {
  queued: { label: "Queued", look: "muted" },
  running: { label: "Running", look: "blue" },
  succeeded: { label: "Succeeded", look: "plain" },
  partial: { label: "Partly failed", look: "yellow" },
  failed: { label: "Failed", look: "red" },
  cancelled: { label: "Cancelled", look: "muted" },
  paused: { label: "Paused", look: "yellow" },
};

const tag = computed(() =>
  props.stuck
    ? {
        label: props.status === "queued" ? "Stuck in the queue" : "Stuck",
        look: "red" as const,
      }
    : display[props.status],
);
</script>

<template>
  <StatusLabel :look="tag.look">{{ tag.label }}</StatusLabel>
</template>
