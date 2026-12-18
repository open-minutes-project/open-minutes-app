<script setup lang="ts">
import type { JobStatus } from "~/utils/admin-work";

import type { TagTone } from "./AppTag.vue";

const props = defineProps<{ status: JobStatus }>();

const display: Record<JobStatus, { label: string; tone: TagTone }> = {
  queued: { label: "Queued", tone: "gray" },
  running: { label: "Running", tone: "blue" },
  succeeded: { label: "Succeeded", tone: "green" },
  partial: { label: "Partly failed", tone: "yellow" },
  failed: { label: "Failed", tone: "red" },
  cancelled: { label: "Cancelled", tone: "gray" },
};

const tag = computed(() => display[props.status]);
</script>

<template>
  <AppTag :tone="tag.tone">{{ tag.label }}</AppTag>
</template>
