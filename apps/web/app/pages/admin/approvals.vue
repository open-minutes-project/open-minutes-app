<script setup lang="ts">
/** Changes connected apps have asked for, to approve or reject (ADR 0025). */
const adminTime = useAdminTime();
const { adminTimeZone } = useRuntimeConfig().public;
const locale = useLocale();
const { data, refresh } = await useFetch("/api/admin/approvals");

useHead({
  title: "Approvals",
  meta: [{ name: "robots", content: "noindex" }],
});

const message = ref("");
const failure = ref("");
const answering = ref("");

const outcomes: Record<string, string> = {
  pending: "Ran out of time",
  approved: "Approved, not run yet",
  rejected: "Rejected",
  cancelled: "Cancelled",
  stale: "Dropped: a record changed",
  running: "Started",
  succeeded: "Done",
  failed: "Failed",
};

const pastColumns = [
  { key: "what", label: "Change" },
  { key: "app", label: "App" },
  { key: "approvedBy", label: "Answered by" },
  { key: "outcome", label: "Outcome" },
  { key: "at", label: "Asked" },
];
const pastRows = computed(() =>
  (data.value?.past ?? []).map((p) => ({
    id: p.id,
    what: planTitle(p.preview),
    app: p.clientName ?? p.clientId,
    approvedBy: p.approvedBy ?? "Nobody",
    outcome: outcomes[p.status] ?? p.status,
    at: adminTime(p.createdAt),
  })),
);

const waiting = computed(() =>
  (data.value?.waiting ?? []).map((plan) => ({
    id: plan.id,
    digest: plan.digest,
    app: plan.clientName ?? plan.clientId,
    steps: plan.preview,
    title: planTitle(plan.preview),
    notes: planNotes(plan.preview),
    mixed: new Set(plan.preview.map((step) => step.tool)).size > 1,
    // Plans wait an hour, so the time alone is enough.
    askedAt: formatClockTime(plan.createdAt, adminTimeZone, locale),
    answerBy: formatClockTime(plan.expiresAt, adminTimeZone, locale),
  })),
);

/**
 * Sends the admin's answer to one plan.
 * @param plan The plan, as shown.
 * @param plan.id Its ID.
 * @param plan.digest What the answer is bound to.
 * @param decision The answer.
 * @returns Nothing.
 */
async function decide(
  plan: { id: string; digest: string },
  decision: "approve" | "reject",
): Promise<void> {
  answering.value = plan.id;
  message.value = "";
  failure.value = "";
  try {
    const { expiresAt } = await $fetch<{ expiresAt: string }>(
      `/api/admin/approvals/${plan.id}`,
      { method: "POST", body: { decision, digest: plan.digest } },
    );
    message.value =
      decision === "approve"
        ? `Approved. Tell the app to go ahead before ${adminTime(expiresAt)}.`
        : "Rejected. Nothing was changed.";
  } catch {
    failure.value = "This change is no longer waiting for an answer.";
  }
  await refresh();
  answering.value = "";
}
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Approvals' }]"
  />
  <PageHeading title="Approvals">
    <p>
      Changes your connected apps have asked for. Nothing happens until you
      approve it here. An approval works once, for 15 minutes, and only if
      nothing it affects has changed.
    </p>
  </PageHeading>
  <p v-if="message" role="status">{{ message }}</p>
  <p v-if="failure" role="alert">{{ failure }}</p>

  <article
    v-for="plan in waiting"
    :id="plan.id"
    :key="plan.id"
    class="card plan"
    data-testid="waiting-plan"
  >
    <h2>{{ plan.title }}</h2>
    <p>
      {{ plan.app }} asked at {{ plan.askedAt }}. Answer by {{ plan.answerBy }}.
    </p>
    <PlanStep
      v-for="(step, index) in plan.steps"
      :key="index"
      :step="step"
      :notes="plan.notes.own[index] ?? []"
      :show-action="plan.mixed"
    />
    <PlanNotes class="shared" :notes="plan.notes.shared" />
    <div class="actions">
      <button
        type="button"
        class="button"
        :disabled="answering !== ''"
        @click="decide(plan, 'approve')"
      >
        Approve
      </button>
      <button
        type="button"
        class="button button--secondary"
        :disabled="answering !== ''"
        @click="decide(plan, 'reject')"
      >
        Reject
      </button>
    </div>
  </article>
  <p v-if="!waiting.length">No changes are waiting.</p>

  <h2>Earlier changes</h2>
  <DataTable
    v-if="pastRows.length"
    caption="Earlier changes, newest first"
    :columns="pastColumns"
    :rows="pastRows"
    row-key="id"
    row-header="what"
  />
  <p v-else>None yet.</p>
</template>

<style scoped>
.plan {
  margin-bottom: var(--space-4);
  overflow-wrap: anywhere;
}

.plan h2 {
  margin-top: 0;
}

.shared {
  max-width: none;
  padding-block: var(--space-2);
  border-top: 1px solid var(--color-border);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
