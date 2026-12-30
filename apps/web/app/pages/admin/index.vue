<script setup lang="ts">
import {
  adminJobKindLabel,
  adminJobTargetLabel,
  formatAudioMinutes,
} from "~/utils/admin-work";

const [{ data: admin }, { data: email }, { data: overview, refresh }] =
  await Promise.all([
    useFetch("/api/admin/me"),
    useFetch("/api/admin/email"),
    useFetch("/api/admin/overview", { key: "admin-overview" }),
  ]);

useHead({
  title: "Admin",
  meta: [{ name: "robots", content: "noindex" }],
});

const adminTime = useAdminTime();
useVisiblePolling(refresh);

const engineLabels: Record<string, string> = {
  "workers-ai": "Whisper on Cloudflare Workers AI",
  "cohere-api": "Cohere Transcribe 2",
  worker: "A transcription worker",
};

const whisperToday = computed(() => {
  const transcription = overview.value?.transcription;
  if (!transcription) return "";
  return `${formatAudioMinutes(transcription.usage.daySeconds)} of ${transcription.limits.dayMinutes}`;
});

const whisperMonth = computed(() => {
  const transcription = overview.value?.transcription;
  if (!transcription) return "";
  return `${formatAudioMinutes(transcription.usage.monthSeconds)} of ${transcription.limits.monthMinutes} this month`;
});

const attentionCount = computed(() => {
  const value = overview.value;
  if (!value) return 0;
  return (
    value.attention.paused.length +
    value.attention.stuckRuns.length +
    value.attention.failedRuns.length +
    value.attention.alerts.length +
    value.backfills.failed.length +
    (value.transcription.budgetStop ? 1 : 0)
  );
});

const alertLabels = {
  failing: "Imports are failing",
  empty: "Imports find no meetings",
};
</script>

<template>
  <PageHeading title="Overview">
    <p data-testid="signed-in-as">Signed in as {{ admin?.email }}.</p>
  </PageHeading>
  <StatusNotice
    v-if="admin && !admin.twoFactorEnabled"
    title="Turn on a second factor"
  >
    <p>
      Your account signs in with a password alone. Soon the admin tools will
      need a code too.
      <NuxtLink to="/admin/security">Set up an authenticator app</NuxtLink>
      now.
    </p>
  </StatusNotice>

  <section aria-labelledby="health-heading" data-testid="overview-health">
    <h2 id="health-heading">Background work</h2>
    <p class="text-muted">
      Updates every 10 seconds while this page is open.
      <NuxtLink to="/admin/activity">See all activity</NuxtLink>
    </p>
    <div v-if="overview" class="stat-grid">
      <StatTile
        label="Queued"
        :value="overview.jobs.queued"
        :detail="
          overview.jobs.oldestQueuedAt
            ? `Oldest since ${adminTime(overview.jobs.oldestQueuedAt)}`
            : 'Nothing waiting'
        "
        :to="{ path: '/admin/activity', query: { status: 'queued' } }"
        test-id="stat-queued"
      />
      <StatTile
        label="Running"
        :value="overview.jobs.running"
        :to="{ path: '/admin/activity', query: { status: 'running' } }"
        test-id="stat-running"
      />
      <StatTile
        label="Stuck"
        :value="overview.jobs.stuck"
        detail="Stopped reporting or waited too long"
        :tone="overview.jobs.stuck > 0 ? 'attention' : 'neutral'"
        :to="{ path: '/admin/activity', query: { status: 'stuck' } }"
        test-id="stat-stuck"
      />
      <StatTile
        label="Failed in the last day"
        :value="overview.jobs.failedSince"
        detail="Failed or partly failed"
        :tone="overview.jobs.failedSince > 0 ? 'attention' : 'neutral'"
        :to="{
          path: '/admin/activity',
          query: { status: 'problems', since: '24h' },
        }"
        test-id="stat-failed"
      />
      <StatTile
        label="Failing sources"
        :value="overview.sources.failing"
        :detail="`Of ${overview.sources.enabled} enabled`"
        :tone="overview.sources.failing > 0 ? 'attention' : 'neutral'"
        to="/admin/sources"
        test-id="stat-sources"
      />
      <StatTile
        label="Backfills under way"
        :value="overview.backfills.open.length"
        :detail="
          overview.backfills.failed.length > 0
            ? `${overview.backfills.failed.length} stopped by failures`
            : undefined
        "
        :tone="overview.backfills.failed.length > 0 ? 'attention' : 'neutral'"
        test-id="stat-backfills"
      />
      <StatTile
        label="Whisper minutes today"
        :value="whisperToday"
        :detail="`${whisperMonth}, ${
          engineLabels[overview.transcription.engine] ??
          overview.transcription.engine
        }`"
        :tone="overview.transcription.budgetStop ? 'attention' : 'neutral'"
        to="/admin/transcription"
        test-id="stat-whisper"
      />
      <StatTile
        label="Waiting for an archived copy"
        :value="overview.archive.backlog"
        :detail="`${overview.archive.archived} of ${overview.archive.links} links saved`"
        to="/admin/links"
        test-id="stat-archive"
      />
      <StatTile
        v-if="email"
        label="Emails this month"
        :value="`${email.month.total} of ${email.included}`"
        :detail="`${email.today.total} today, ${email.month.failed} failed this month`"
        :tone="
          email.month.total > email.included || email.month.failed > 0
            ? 'attention'
            : 'neutral'
        "
        to="/admin/email"
        test-id="stat-email"
      />
      <StatTile
        label="Broken links"
        :value="overview.links.broken"
        :detail="`${overview.links.due} due for checking`"
        to="/admin/links"
        test-id="stat-links"
      />
      <StatTile
        label="Waiting for review"
        :value="overview.reviews.pending"
        to="/review"
        test-id="stat-reviews"
      />
    </div>
  </section>

  <section aria-labelledby="attention-heading" data-testid="needs-attention">
    <h2 id="attention-heading">Needs attention</h2>
    <p v-if="attentionCount === 0">Nothing needs attention.</p>
    <ul v-else class="attention-list">
      <li v-for="pause in overview?.attention.paused ?? []" :key="pause.label">
        <AppTag tone="yellow">Paused</AppTag>{{ " " }}
        <NuxtLink to="/admin/schedule">{{ pause.label }}</NuxtLink
        ><template v-if="pause.by">, by {{ pause.by }}</template> since
        {{ adminTime(pause.at) }}
      </li>
      <li v-if="overview?.transcription.budgetStop">
        <AppTag tone="yellow">Paused by budget</AppTag>
        {{ overview.transcription.budgetStop }}
        <NuxtLink to="/admin/transcription">Transcription</NuxtLink>
      </li>
      <li
        v-for="alert in overview?.attention.alerts ?? []"
        :key="alert.sourceId"
      >
        <AppTag tone="red">{{ alertLabels[alert.kind] }}</AppTag>{{ " " }}
        <NuxtLink :to="`/admin/sources/${alert.sourceId}`">
          {{ alert.sourceName }}</NuxtLink
        >, since {{ adminTime(alert.openedAt) }}
      </li>
      <li
        v-for="backfill in overview?.backfills.failed ?? []"
        :key="backfill.id"
      >
        <AppTag tone="red">Backfill stopped</AppTag>{{ " " }}
        <NuxtLink :to="`/admin/sources/${backfill.sourceId}`">
          {{ backfill.sourceName }}</NuxtLink
        ><template v-if="backfill.lastError"
          >: {{ backfill.lastError }}</template
        >
      </li>
      <li v-for="run in overview?.attention.stuckRuns ?? []" :key="run.id">
        <JobStatusTag :status="run.status" stuck />{{ " " }}
        <NuxtLink :to="`/admin/activity/${run.id}`">
          {{ adminJobKindLabel(run.kind) }} of
          {{ adminJobTargetLabel(run) }}</NuxtLink
        ><template v-if="run.heartbeatAt"
          >, last report {{ adminTime(run.heartbeatAt) }}</template
        >
      </li>
      <li v-for="run in overview?.attention.failedRuns ?? []" :key="run.id">
        <JobStatusTag :status="run.status" />{{ " " }}
        <NuxtLink :to="`/admin/activity/${run.id}`">
          {{ adminJobKindLabel(run.kind) }} of
          {{ adminJobTargetLabel(run) }}</NuxtLink
        ><template v-if="run.finishedAt"
          >, {{ adminTime(run.finishedAt) }}</template
        >
      </li>
    </ul>
  </section>

  <section
    v-if="overview?.backfills.open.length"
    aria-labelledby="backfills-heading"
  >
    <h2 id="backfills-heading">Backfills under way</h2>
    <ul class="attention-list">
      <li v-for="backfill in overview.backfills.open" :key="backfill.id">
        <NuxtLink :to="`/admin/sources/${backfill.sourceId}`">{{
          backfill.sourceName
        }}</NuxtLink
        >: {{ Math.round(backfill.progress * 100) }}% done{{
          backfill.status === "paused" ? ", paused" : ""
        }}
      </li>
    </ul>
  </section>
</template>

<style scoped>
.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  gap: var(--space-2);
}

.attention-list {
  display: grid;
  gap: var(--space-1);
  max-width: none;
  padding-left: 0;
  list-style: none;
}
</style>
