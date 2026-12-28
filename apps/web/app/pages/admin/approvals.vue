<script setup lang="ts">
/** Changes connected apps have asked for, to approve or reject (ADR 0025). */
const adminTime = useAdminTime();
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
    what: p.preview.map((step) => step.title).join(", "),
    app: p.clientName ?? p.clientId,
    approvedBy: p.approvedBy ?? "Nobody",
    outcome: outcomes[p.status] ?? p.status,
    at: adminTime(p.createdAt),
  })),
);

/**
 * Writes a value for the admin to read.
 * @param value A field's value.
 * @returns Text as it is, and anything else as JSON.
 */
function shown(value: unknown): string {
  if (value === null || value === "") return "Empty";
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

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
    v-for="plan in data?.waiting ?? []"
    :id="plan.id"
    :key="plan.id"
    class="card plan"
    data-testid="waiting-plan"
  >
    <h2>{{ plan.preview.map((step) => step.title).join(", ") }}</h2>
    <p>
      {{ plan.clientName ?? plan.clientId }} asked for {{ plan.requestedBy }} on
      {{ adminTime(plan.createdAt) }}. It waits until
      {{ adminTime(plan.expiresAt) }}.
    </p>
    <section v-for="(step, index) in plan.preview" :key="index">
      <h3 v-if="plan.preview.length > 1">{{ index + 1 }}. {{ step.title }}</h3>
      <ul>
        <li v-for="target in step.targets" :key="target.id">
          {{ target.label
          }}<template v-if="target.version">
            <br /><code>{{ target.id }}</code></template
          >
        </li>
      </ul>
      <dl v-if="step.fields.length" class="fields">
        <div v-for="field in step.fields" :key="field.name">
          <dt>{{ field.name }}</dt>
          <dd v-if="'before' in field">
            <span class="text-muted">Now:</span>
            <pre>{{ shown(field.before) }}</pre>
          </dd>
          <dd>
            <span v-if="'before' in field" class="text-muted">Becomes:</span>
            <pre>{{ shown(field.after) }}</pre>
          </dd>
        </div>
      </dl>
      <ul class="effects">
        <li v-if="step.public">Visitors will see this change.</li>
        <li v-if="step.jobs">Starts work: {{ step.jobs }}</li>
        <li v-if="step.irreversible">
          <strong>Can't be undone:</strong> {{ step.irreversible }}
        </li>
        <li v-if="step.cost">Limits: {{ step.cost }}</li>
      </ul>
    </section>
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
  <p v-if="!data?.waiting.length">No changes are waiting.</p>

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

.fields > div {
  padding-block: 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.fields dt {
  font-weight: var(--weight-strong);
}

.fields dd {
  margin: 0;
}

.fields pre {
  margin: 0;
  font: inherit;
  white-space: pre-wrap;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
