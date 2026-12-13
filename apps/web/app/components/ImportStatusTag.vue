<script setup lang="ts">
import type { TagTone } from "./AppTag.vue";

/** How an import run went. */
export type ImportStatus = "running" | "succeeded" | "partial" | "failed";

const props = defineProps<{ status: ImportStatus }>();

const display: Record<ImportStatus, { label: string; tone: TagTone }> = {
  running: { label: "Running", tone: "blue" },
  succeeded: { label: "Succeeded", tone: "green" },
  partial: { label: "Partly failed", tone: "yellow" },
  failed: { label: "Failed", tone: "red" },
};

const tag = computed(() => display[props.status]);
</script>

<template>
  <AppTag :tone="tag.tone">{{ tag.label }}</AppTag>
</template>
