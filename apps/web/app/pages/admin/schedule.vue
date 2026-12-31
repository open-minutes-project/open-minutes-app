<script setup lang="ts">
import type { SchedulePause, ScheduleRow } from "@pma/db";

import type { Detail } from "~/components/DetailList.vue";
import { adminJobKindLabel } from "~/utils/admin-work";

const { data: page, refresh } = await useFetch("/api/admin/schedule", {
  key: "admin-schedule",
});

useHead({
  title: "Schedule",
  meta: [{ name: "robots", content: "noindex" }],
});

const adminTime = useAdminTime();
const { adminTimeZone } = useRuntimeConfig().public;
const locale = useLocale();
useVisiblePolling(refresh);

type JobAction = NonNullable<ScheduleRow["runNow"]>;

const busy = ref<string | null>(null);
const message = ref("");
const failure = ref("");

const queuedMessages: Record<JobAction, (runs: number) => string> = {
  imports: (runs) =>
    `${runs} import ${runs === 1 ? "run" : "runs"} queued. They will start within a minute or two.`,
  transcripts: () =>
    "Transcript search queued. It will start within a minute or two.",
  links: () => "Link check queued. It will start within a minute or two.",
};

/**
 * Reads a readable message from a failed request.
 * @param caught What $fetch threw.
 * @param fallback What to say when the server gave no reason.
 * @returns The message.
 */
function errorMessage(caught: unknown, fallback: string): string {
  const error = caught as {
    data?: { statusMessage?: string; data?: { error?: string } };
  };
  return error.data?.data?.error ?? error.data?.statusMessage ?? fallback;
}

/**
 * Runs a request for one control, says how it went and reloads the page.
 * @param key Which control is busy.
 * @param request The request.
 * @param done What to say when it worked.
 * @param fallback What to say when it failed for no given reason.
 * @returns Nothing.
 */
async function act<T>(
  key: string,
  request: () => Promise<T>,
  done: (result: T) => string,
  fallback: string,
): Promise<void> {
  busy.value = key;
  message.value = "";
  failure.value = "";
  try {
    message.value = done(await request());
  } catch (caught) {
    failure.value = errorMessage(caught, fallback);
  } finally {
    busy.value = null;
    await refresh().catch(() => {});
  }
}

/**
 * Queues a schedule's work now.
 * @param job The admin job route.
 * @returns Nothing.
 */
async function runNow(job: JobAction): Promise<void> {
  await act(
    `run-${job}`,
    async () =>
      await $fetch<{ runIds: string[] }>(`/api/admin/jobs/${job}`, {
        method: "POST",
      }),
    (result) => queuedMessages[job](result.runIds.length),
    "The job couldn't be queued. Try again.",
  );
}

/**
 * Pauses or resumes a switch.
 * @param target The switch: "all" or a schedule's key.
 * @param label What it's called, for the message.
 * @param paused Whether to pause it.
 * @returns Nothing.
 */
async function setPaused(
  target: string,
  label: string,
  paused: boolean,
): Promise<void> {
  await act(
    `pause-${target}`,
    async () =>
      await $fetch("/api/admin/schedule/pause", {
        method: "POST",
        body: { target, paused },
      }),
    () =>
      paused
        ? `${label} paused. Work already running finishes.`
        : `${label} resumed. It runs again at its next time.`,
    "That couldn't be changed. Try again.",
  );
}

/**
 * Says who paused a switch and when.
 * @param pause The pause.
 * @returns Such as "Paused by Ana on December 18, 2026 at 1:49 PM PST".
 */
function pausedBy(pause: SchedulePause): string {
  const who = pause.by ? ` by ${pause.by.name}` : "";
  return `Paused${who} on ${adminTime(pause.at)}`;
}

/**
 * Lists the times of day a schedule runs, soonest first, in the admin time
 * zone.
 * @param row The schedule.
 * @returns Such as "4:00 PM PST, 8:00 PM PST, 4:00 AM PST and 10:00 AM PST".
 */
function runTimes(row: ScheduleRow): string {
  const times = row.runsInNextDay.map((at) =>
    formatClockTime(at, adminTimeZone, locale),
  );
  return new Intl.ListFormat(locale, { type: "conjunction" }).format(times);
}

/**
 * Says how a schedule's last run went.
 * @param row The schedule.
 * @returns Such as "2 succeeded, 1 failed".
 */
function roundOutcome(row: ScheduleRow): string {
  const round = row.lastRun?.round;
  if (!round) return "";
  return Object.entries(round)
    .map(([status, n]) => `${n} ${status}`)
    .join(", ");
}

/**
 * Says how many browser notifications went out, for everyone together.
 * @returns Such as "120 sent, 2 failed".
 */
function sentAndFailed(): string {
  const { sent = 0, failed = 0 } = page.value?.notifications ?? {};
  return `${sent} sent, ${failed} failed`;
}

/**
 * Says when a schedule last ran.
 * @param row The schedule.
 * @returns Such as "Import queued …"; null when its runs aren't recorded.
 */
function lastRun(row: ScheduleRow): string | null {
  if (!row.kind) return null;
  return row.lastRun
    ? `${adminJobKindLabel(row.kind)} queued ${adminTime(row.lastRun.queuedAt)}`
    : "None yet";
}

/**
 * The facts listed for a schedule.
 * @param row The schedule.
 * @returns The details.
 */
function details(row: ScheduleRow): Detail[] {
  const paused = row.pause ?? page.value?.allPaused ?? null;
  return [
    { label: "How often", value: row.cadence },
    { label: "Runs at", value: runTimes(row) },
    { label: "Queues", value: row.queues },
    {
      label: "Next run",
      value: paused
        ? `Skipped while paused (due ${adminTime(row.nextRunAt)})`
        : adminTime(row.nextRunAt),
    },
    {
      label: "Last 30 days",
      value: row.key === "notifications" ? sentAndFailed() : null,
    },
    {
      label: "Last run",
      value: lastRun(row),
      to: row.lastRun ? `/admin/activity/${row.lastRun.id}` : undefined,
    },
    { label: "Last round", value: roundOutcome(row) },
    { label: "Paused", value: row.pause ? pausedBy(row.pause) : null },
  ];
}
</script>

<template>
  <PageHeading title="Schedule">
    <p>
      When the ingest Worker runs each kind of background work. Pausing stops
      scheduled runs only: work already running finishes, and you can still run
      work now.
    </p>
  </PageHeading>

  <p
    v-if="message"
    class="text-muted"
    role="status"
    data-testid="schedule-status"
  >
    {{ message }}
  </p>
  <p v-if="failure" role="alert" data-testid="schedule-error">
    {{ failure }}
  </p>

  <template v-if="page">
    <section aria-labelledby="all-heading" data-testid="schedule-all">
      <h2 id="all-heading">All scheduled work</h2>
      <p v-if="page.allPaused" data-testid="all-paused">
        <AppTag tone="yellow">Paused</AppTag>
        {{ pausedBy(page.allPaused) }}. No scheduled work runs until it's
        resumed.
      </p>
      <p v-else>Every schedule below runs unless it's paused on its own.</p>
      <button
        type="button"
        class="button button--secondary"
        :disabled="busy !== null"
        data-testid="pause-all"
        @click="setPaused('all', 'All scheduled work', page.allPaused === null)"
      >
        {{ page.allPaused ? "Resume all" : "Pause all" }}
      </button>
    </section>

    <section
      v-for="row in page.schedules"
      :key="row.key"
      :aria-labelledby="`schedule-${row.key}-heading`"
      :data-testid="`schedule-${row.key}`"
    >
      <h2 :id="`schedule-${row.key}-heading`">
        {{ row.label }}
      </h2>
      <p v-if="row.pause || row.lastRun">
        <AppTag v-if="row.pause" tone="yellow">Paused</AppTag>
        <template v-if="row.lastRun">
          Last run:
          <JobStatusTag
            :status="row.lastRun.status"
            :stuck="row.lastRun.stuck"
          />
        </template>
      </p>
      <DetailList :items="details(row)" />
      <p class="schedule-actions">
        <button
          v-if="row.runNow"
          type="button"
          class="button"
          :disabled="busy !== null"
          :data-testid="`run-now-${row.key}`"
          @click="runNow(row.runNow)"
        >
          Run now
        </button>
        <button
          type="button"
          class="button button--secondary"
          :disabled="busy !== null"
          :data-testid="`pause-${row.key}`"
          @click="setPaused(row.key, row.label, row.pause === null)"
        >
          {{ row.pause ? "Resume" : "Pause" }}
        </button>
        <NuxtLink
          v-if="row.kind"
          :to="{ path: '/admin/activity', query: { kind: row.kind } }"
        >
          See its runs
        </NuxtLink>
      </p>
    </section>

    <section aria-labelledby="sources-heading" data-testid="schedule-sources">
      <h2 id="sources-heading">Sources</h2>
      <p>
        {{ page.sourcesOn }}
        {{ page.sourcesOn === 1 ? "source is" : "sources are" }} turned on and
        imported on the schedule. Turn a source off on its page to skip it.
      </p>
      <ul v-if="page.sourcesOff.length" class="schedule-sources">
        <li v-for="source in page.sourcesOff" :key="source.id">
          <AppTag tone="gray">Off</AppTag>{{ " " }}
          <NuxtLink :to="`/admin/sources/${source.id}`">{{
            source.name
          }}</NuxtLink
          ><template v-if="source.at">
            , turned off{{ source.by ? ` by ${source.by.name}` : "" }} on
            {{ adminTime(source.at) }}</template
          >
        </li>
      </ul>
    </section>
  </template>
</template>

<style scoped>
.schedule-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.schedule-sources {
  display: grid;
  gap: var(--space-1);
  max-width: none;
  padding-left: 0;
  list-style: none;
}
</style>
