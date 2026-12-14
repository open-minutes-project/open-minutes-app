<script setup lang="ts">
import {
  adminJobBudgetPause,
  adminJobTriggerLabel,
  formatAdminJobSummary,
  type AdminJobRow,
} from "~/utils/admin-work";

/** A stable table of current or recent background job runs. */
const props = defineProps<{
  caption: string;
  rows: AdminJobRow[];
  emptyText: string;
  testId?: string;
}>();

const adminTime = useAdminTime();

const columns = [
  { key: "status", label: "Status" },
  { key: "triggerLabel", label: "Trigger" },
  { key: "targetLabel", label: "Target" },
  { key: "queuedAt", label: "Queued" },
  { key: "startedAt", label: "Started" },
  { key: "finishedAt", label: "Finished" },
  { key: "result", label: "Result" },
  { key: "error", label: "Error" },
];

const prepared = computed(() =>
  props.rows.map((row) => ({
    id: row.id,
    status: row.status,
    error: row.error,
    queuedAt: row.queuedAt,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    targetPath: row.targetPath,
    triggerLabel: adminJobTriggerLabel(row),
    targetLabel:
      row.targetName ??
      row.targetId ??
      (row.kind === "transcript_scan"
        ? "All recordings"
        : row.kind === "link_check"
          ? "All links"
          : "—"),
    result: formatAdminJobSummary(row.kind, row.summary),
    budgetPause: adminJobBudgetPause(row.summary),
  })),
);
</script>

<template>
  <p v-if="!props.rows.length" :data-testid="props.testId">
    {{ props.emptyText }}
  </p>
  <div v-else :data-testid="props.testId">
    <DataTable
      :caption="props.caption"
      :columns="columns"
      :rows="prepared"
      row-key="id"
      row-header="targetLabel"
    >
      <template #cell-status="{ row }">
        <JobStatusTag :status="row.status" />
      </template>
      <template #cell-triggerLabel="{ row }">
        {{ row.triggerLabel }}
      </template>
      <template #cell-targetLabel="{ row }">
        <NuxtLink v-if="row.targetPath" :to="row.targetPath">
          {{ row.targetLabel }}
        </NuxtLink>
        <template v-else>{{ row.targetLabel }}</template>
      </template>
      <template #cell-queuedAt="{ row }">
        {{ adminTime(row.queuedAt) }}
      </template>
      <template #cell-startedAt="{ row }">
        {{ row.startedAt ? adminTime(row.startedAt) : "—" }}
      </template>
      <template #cell-finishedAt="{ row }">
        {{ row.finishedAt ? adminTime(row.finishedAt) : "—" }}
      </template>
      <template #cell-result="{ row }">
        <AppTag v-if="row.budgetPause" tone="yellow"> Paused by budget </AppTag>
        {{ " " }}{{ row.result }}
        <span v-if="row.budgetPause" class="budget-reason">
          — {{ row.budgetPause }}</span
        >
      </template>
      <template #cell-error="{ row }">
        <details v-if="row.error" class="job-error">
          <summary>Show error</summary>
          <p>{{ row.error }}</p>
        </details>
        <template v-else>—</template>
      </template>
    </DataTable>
  </div>
</template>

<style scoped>
.budget-reason {
  color: var(--color-ink-muted);
}

.job-error p {
  margin: var(--space-1) 0 0;
}
</style>
