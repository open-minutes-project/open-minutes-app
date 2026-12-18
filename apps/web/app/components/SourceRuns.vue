<script setup lang="ts">
import type { SourceRun } from "@pma/db";

/** A source's latest import runs, newest first, with their errors. */
// A mapped copy of the type, which the table can read field by field.
type RunRow = { [K in keyof SourceRun]: SourceRun[K] };

const props = defineProps<{ runs: RunRow[] }>();
const rows = computed(() => props.runs);

const adminTime = useAdminTime();

const columns = [
  { key: "startedAt", label: "Started" },
  { key: "trigger", label: "Trigger" },
  { key: "status", label: "Status" },
  { key: "meetingsListed", label: "Listed", numeric: true },
  { key: "meetingsCreated", label: "New", numeric: true },
  { key: "meetingsUpdated", label: "Updated", numeric: true },
  { key: "meetingsFailed", label: "Failed", numeric: true },
  { key: "versionsAdded", label: "New versions", numeric: true },
  { key: "errors", label: "Errors" },
];

const triggerLabels: Record<string, string> = {
  schedule: "Scheduled",
  manual: "Manual",
  replay: "Replay",
};
</script>

<template>
  <DataTable
    v-if="rows.length"
    caption="Latest import runs, newest first"
    :columns="columns"
    :rows="rows"
    row-key="id"
    row-header="startedAt"
  >
    <template #cell-startedAt="{ row }">
      {{ adminTime(row.startedAt) }}
    </template>
    <template #cell-trigger="{ row }">
      {{
        row.backfillId
          ? "Backfill"
          : (triggerLabels[row.trigger] ?? row.trigger)
      }}
    </template>
    <template #cell-status="{ row }">
      <ImportStatusTag :status="row.status" />
    </template>
    <template #cell-errors="{ row }">
      <details v-if="row.errors.length">
        <summary>
          {{ row.errors.length }}
          {{ row.errors.length === 1 ? "error" : "errors" }}
        </summary>
        <ul class="errors">
          <li v-for="(error, index) in row.errors" :key="index">
            <code v-if="error.ref">{{ error.ref }}</code>
            {{ error.message }}
          </li>
        </ul>
      </details>
      <template v-else>None</template>
    </template>
  </DataTable>
  <p v-else>This source hasn't run yet.</p>
</template>

<style scoped>
.errors {
  margin: var(--space-1) 0 0;
  padding-left: var(--space-3);
  font-size: var(--text-sm);
}
</style>
