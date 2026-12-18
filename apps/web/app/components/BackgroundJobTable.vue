<script setup lang="ts">
import {
  adminJobBudgetPause,
  formatAdminJobSummary,
} from "~/utils/admin-job-summary";
import {
  adminJobKindLabel,
  adminJobTargetLabel,
  adminJobTriggerLabel,
  type AdminJobRow,
} from "~/utils/admin-work";

/**
 * A table of background job runs, each linking to its detail page. The kind
 * column shows when the table mixes kinds, as on the Activity page.
 */
const props = defineProps<{
  caption: string;
  rows: AdminJobRow[];
  emptyText: string;
  testId?: string;
  showKind?: boolean;
}>();

const adminTime = useAdminTime();

const columns = computed(() => [
  { key: "status", label: "Status" },
  ...(props.showKind ? [{ key: "kindLabel", label: "Kind" }] : []),
  { key: "targetLabel", label: "Target" },
  { key: "triggerLabel", label: "Trigger" },
  { key: "queuedAt", label: "Queued" },
  { key: "finishedAt", label: "Finished" },
  { key: "result", label: "Result" },
  { key: "details", label: "Details" },
]);

const prepared = computed(() =>
  props.rows.map((row) => ({
    id: row.id,
    status: row.status,
    stuck: row.stuck,
    error: row.error,
    queuedAt: row.queuedAt,
    finishedAt: row.finishedAt,
    targetPath: row.targetPath,
    kindLabel: adminJobKindLabel(row.kind),
    triggerLabel: adminJobTriggerLabel(row),
    targetLabel: adminJobTargetLabel(row),
    result: formatAdminJobSummary(row.kind, row.summary),
    budgetPause: adminJobBudgetPause(row.summary),
    details: `/admin/activity/${row.id}`,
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
        <JobStatusTag :status="row.status" :stuck="row.stuck" />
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
      <template #cell-finishedAt="{ row }">
        {{ row.finishedAt ? adminTime(row.finishedAt) : "—" }}
      </template>
      <template #cell-result="{ row }">
        <AppTag v-if="row.budgetPause" tone="yellow"> Paused by budget </AppTag>
        {{ " " }}{{ row.result }}
        <span v-if="row.budgetPause" class="job-note">
          — {{ row.budgetPause }}</span
        >
        <span v-if="row.error" class="job-note job-error">
          {{ row.error }}</span
        >
      </template>
      <template #cell-details="{ row }">
        <NuxtLink :to="row.details" data-testid="run-details">
          Details<span class="visually-hidden">
            for {{ row.kindLabel.toLowerCase() }} of {{ row.targetLabel }},
            queued {{ adminTime(row.queuedAt) }}</span
          >
        </NuxtLink>
      </template>
    </DataTable>
  </div>
</template>

<style scoped>
.job-note {
  color: var(--color-ink-muted);
}

/* The detail page has the whole error; two lines are enough here. */
.job-error {
  display: -webkit-box;
  margin-top: var(--space-1);
  overflow: hidden;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}
</style>
