<script setup lang="ts">
import type { StatusLook } from "~/utils/status-looks";

/** How an import run went. */
export type ImportStatus = "running" | "succeeded" | "partial" | "failed";

const props = defineProps<{ status: ImportStatus }>();

const display: Record<ImportStatus, { label: string; look: StatusLook }> = {
  running: { label: "Running", look: "blue" },
  succeeded: { label: "Succeeded", look: "plain" },
  partial: { label: "Partly failed", look: "yellow" },
  failed: { label: "Failed", look: "red" },
};

const tag = computed(() => display[props.status]);
</script>

<template>
  <StatusLabel :look="tag.look">{{ tag.label }}</StatusLabel>
</template>
