<script setup lang="ts">
import { formatAudioMinutes, type AdminJobRow } from "~/utils/admin-work";

interface BackgroundWorkResponse {
  imports: {
    enabledSources: number;
    failingSources: number;
    openAlerts: number;
    current: AdminJobRow[];
    recent: AdminJobRow[];
  };
  transcriptions: {
    engine: string;
    usage: { daySeconds: number; monthSeconds: number };
    limits: { dayMinutes: number; monthMinutes: number };
    budgetStop: string | null;
    current: AdminJobRow[];
    recent: AdminJobRow[];
  };
  linkChecks: {
    due: number;
    broken: number;
    current: AdminJobRow[];
    recent: AdminJobRow[];
  };
}

type Section = "imports" | "transcriptions" | "links";
type JobAction = "imports" | "transcripts" | "links";

const [{ data: admin }, { data: email }, { data: work, refresh }] =
  await Promise.all([
    useFetch("/api/admin/me"),
    useFetch("/api/admin/email"),
    useFetch<BackgroundWorkResponse>("/api/admin/jobs", {
      key: "admin-background-work",
    }),
  ]);

useHead({
  title: "Admin",
  meta: [{ name: "robots", content: "noindex" }],
});

const engineLabels: Record<string, string> = {
  "workers-ai": "Whisper on Cloudflare Workers AI",
  "cohere-api": "Cohere Transcribe 2",
  worker: "A transcription worker",
};

const busy = ref<JobAction | null>(null);
const messages = reactive<Record<Section, string>>({
  imports: "",
  transcriptions: "",
  links: "",
});
const failures = reactive<Record<Section, string>>({
  imports: "",
  transcriptions: "",
  links: "",
});
let pollTimer: ReturnType<typeof setTimeout> | undefined;

const importsActive = computed(
  () => (work.value?.imports.current.length ?? 0) > 0,
);
const transcriptScanActive = computed(
  () =>
    work.value?.transcriptions.current.some(
      (run) => run.kind === "transcript_scan",
    ) ?? false,
);
const linksActive = computed(
  () => (work.value?.linkChecks.current.length ?? 0) > 0,
);
const anyActive = computed(
  () =>
    importsActive.value ||
    (work.value?.transcriptions.current.length ?? 0) > 0 ||
    linksActive.value,
);

const importFacts = computed(() => [
  {
    label: "Enabled sources",
    value: String(work.value?.imports.enabledSources ?? 0),
  },
  {
    label: "Failing sources",
    value: String(work.value?.imports.failingSources ?? 0),
  },
  {
    label: "Open source alerts",
    value: String(work.value?.imports.openAlerts ?? 0),
  },
]);

const transcriptionFacts = computed(() => {
  const transcriptions = work.value?.transcriptions;
  if (!transcriptions) return [];
  return [
    {
      label: "New jobs use",
      value: engineLabels[transcriptions.engine] ?? transcriptions.engine,
    },
    {
      label: "Whisper today",
      value: `${formatAudioMinutes(transcriptions.usage.daySeconds)} of ${transcriptions.limits.dayMinutes} minutes`,
    },
    {
      label: "Whisper this month",
      value: `${formatAudioMinutes(transcriptions.usage.monthSeconds)} of ${transcriptions.limits.monthMinutes} minutes`,
    },
  ];
});

const linkFacts = computed(() => [
  {
    label: "Links due for checking",
    value: String(work.value?.linkChecks.due ?? 0),
  },
  {
    label: "Broken links",
    value: String(work.value?.linkChecks.broken ?? 0),
  },
]);

/** Stops polling the Background work data. */
function stopPolling(): void {
  if (pollTimer !== undefined) {
    clearTimeout(pollTimer);
    pollTimer = undefined;
  }
}

/** Refreshes active rows every few seconds and stops once none remain. */
function pollWork(): void {
  stopPolling();
  if (!import.meta.client || !anyActive.value) return;
  pollTimer = setTimeout(async () => {
    try {
      await refresh();
    } catch {
      // Keep the last known rows; a later poll can recover.
    } finally {
      pollWork();
    }
  }, 5000);
}

watch(anyActive, pollWork);
onMounted(pollWork);
onBeforeUnmount(stopPolling);

/**
 * Maps a POST action to the section that displays its result.
 * @param job The API job name.
 * @returns The matching page section.
 */
function sectionFor(job: JobAction): Section {
  if (job === "imports") return "imports";
  if (job === "transcripts") return "transcriptions";
  return "links";
}

/**
 * Queues a scheduled job now and refreshes the console without reloading.
 * @param job The API job name.
 */
async function runJob(job: JobAction): Promise<void> {
  const section = sectionFor(job);
  busy.value = job;
  messages[section] = "";
  failures[section] = "";
  try {
    const result = await $fetch<{
      queued: number;
      skipped: number;
      runIds: string[];
    }>(`/api/admin/jobs/${job}`, { method: "POST" });
    await refresh();
    if (job === "imports") {
      const runs = result.runIds.length;
      messages[section] =
        `${runs} import ${runs === 1 ? "run" : "runs"} queued. They will start within a minute or two.`;
    } else if (job === "transcripts") {
      messages[section] =
        "Transcript search queued. It will start within a minute or two.";
    } else {
      messages[section] =
        "Link check queued. It will start within a minute or two.";
    }
  } catch (caught) {
    const error = caught as {
      statusCode?: number;
      status?: number;
      data?: { statusMessage?: string; data?: { error?: string } };
    };
    if ((error.statusCode ?? error.status) === 409) {
      messages[section] =
        error.data?.statusMessage ??
        "An equivalent job is already queued or running.";
    } else {
      failures[section] =
        error.data?.data?.error ??
        error.data?.statusMessage ??
        "The job couldn't be queued. Try again.";
    }
    await refresh().catch(() => {});
  } finally {
    busy.value = null;
  }
}

/** Ends the session and returns to the public site. */
async function signOut(): Promise<void> {
  // Better Auth requires a JSON body, even an empty one.
  await $fetch("/api/auth/sign-out", { method: "POST", body: {} });
  await navigateTo("/");
}
</script>

<template>
  <PageHeading title="Admin">
    <p data-testid="signed-in-as">Signed in as {{ admin?.email }}.</p>
  </PageHeading>
  <StatusNotice
    v-if="admin && !admin.twoFactorEnabled"
    title="Turn on a second factor"
  >
    <p>
      Your account signs in with a password alone.
      <NuxtLink to="/admin/security">Set up an authenticator app</NuxtLink>
      before adding another admin.
    </p>
  </StatusNotice>
  <p>
    <NuxtLink to="/admin/governments/new" class="button">
      Add a government
    </NuxtLink>
  </p>
  <ul>
    <li>
      <NuxtLink to="/admin/sources">Sources</NuxtLink>: each source's health,
      import runs and settings.
    </li>
    <li>
      <NuxtLink to="/admin/plugins">Plugins</NuxtLink>: the code that reads each
      meeting platform, and an editor to write and test new code.
    </li>
    <li>
      <NuxtLink to="/admin/people">People</NuxtLink>: who has signed in,
      requests to contribute, roles and suspensions.
    </li>
    <li>
      <NuxtLink to="/review">Review</NuxtLink>: contributors' suggestions and
      readers' problem reports.
    </li>
    <li>
      <NuxtLink to="/admin/press">Press coverage</NuxtLink>: news articles
      linked to meetings, agenda items, bodies and people.
    </li>
  </ul>

  <section
    aria-labelledby="background-work-heading"
    data-testid="background-work"
  >
    <h2 id="background-work-heading">Background work</h2>
    <p>
      Current work and recent outcomes. Scheduled work runs on its own; use a
      section's action to start it sooner.
    </p>

    <section
      class="background-section"
      aria-labelledby="background-imports-heading"
      data-testid="imports-section"
    >
      <h3 id="background-imports-heading">Imports</h3>
      <DetailList :items="importFacts" />
      <p class="background-section__action">
        <button
          v-if="!importsActive && (work?.imports.enabledSources ?? 0) > 0"
          type="button"
          class="button button--secondary"
          :disabled="busy !== null"
          data-testid="run-imports"
          @click="runJob('imports')"
        >
          Import enabled sources
        </button>
        <span v-else-if="(work?.imports.enabledSources ?? 0) === 0">
          No enabled sources to import.
        </span>
        <span v-else data-testid="imports-active">
          An import is already queued or running. The list refreshes until it
          finishes.
        </span>
      </p>
      <p role="status" data-testid="imports-status">{{ messages.imports }}</p>
      <p v-if="failures.imports" role="alert" data-testid="imports-error">
        {{ failures.imports }}
      </p>
      <h4>Current</h4>
      <BackgroundJobTable
        caption="Current import runs"
        :rows="work?.imports.current ?? []"
        empty-text="No imports are queued or running."
        test-id="current-imports"
      />
      <h4>Recent</h4>
      <BackgroundJobTable
        caption="Recent import runs, newest first"
        :rows="work?.imports.recent ?? []"
        empty-text="No import has finished yet."
        test-id="recent-imports"
      />
    </section>

    <section
      class="background-section"
      aria-labelledby="background-transcriptions-heading"
      data-testid="transcriptions-section"
    >
      <h3 id="background-transcriptions-heading">Transcriptions</h3>
      <DetailList :items="transcriptionFacts" />
      <p
        v-if="work?.transcriptions.budgetStop"
        data-testid="budget-stop"
        class="budget-stop"
      >
        <AppTag tone="yellow">Paused by budget</AppTag>
        {{ work.transcriptions.budgetStop }}
      </p>
      <p v-else class="text-muted">
        Whisper is within its daily and monthly limits.
      </p>
      <p class="background-section__action">
        <button
          v-if="!transcriptScanActive"
          type="button"
          class="button button--secondary"
          :disabled="busy !== null"
          data-testid="run-transcripts"
          @click="runJob('transcripts')"
        >
          Look for transcripts
        </button>
        <span v-else data-testid="transcripts-active">
          A transcript search is already queued or running. The list refreshes
          until it finishes.
        </span>
      </p>
      <p role="status" data-testid="transcripts-status">
        {{ messages.transcriptions }}
      </p>
      <p
        v-if="failures.transcriptions"
        role="alert"
        data-testid="transcripts-error"
      >
        {{ failures.transcriptions }}
      </p>
      <h4>Current</h4>
      <BackgroundJobTable
        caption="Current transcript work"
        :rows="work?.transcriptions.current ?? []"
        empty-text="No transcript work is queued or running."
        test-id="current-transcriptions"
      />
      <h4>Recent</h4>
      <BackgroundJobTable
        caption="Recent transcript work, newest first"
        :rows="work?.transcriptions.recent ?? []"
        empty-text="No transcript scan or targeted transcription has finished yet."
        test-id="recent-transcriptions"
      />
    </section>

    <section
      class="background-section"
      aria-labelledby="background-links-heading"
      data-testid="links-section"
    >
      <h3 id="background-links-heading">Link checks</h3>
      <DetailList :items="linkFacts" />
      <p class="background-section__action">
        <button
          v-if="!linksActive"
          type="button"
          class="button button--secondary"
          :disabled="busy !== null"
          data-testid="run-links"
          @click="runJob('links')"
        >
          Check links
        </button>
        <span v-else data-testid="links-active">
          A link check is already queued or running. The list refreshes until it
          finishes.
        </span>
        {{ " " }}<NuxtLink to="/admin/links">Broken links</NuxtLink>
      </p>
      <p role="status" data-testid="links-status">{{ messages.links }}</p>
      <p v-if="failures.links" role="alert" data-testid="links-error">
        {{ failures.links }}
      </p>
      <h4>Current</h4>
      <BackgroundJobTable
        caption="Current link checks"
        :rows="work?.linkChecks.current ?? []"
        empty-text="No link check is queued or running."
        test-id="current-links"
      />
      <h4>Recent</h4>
      <BackgroundJobTable
        caption="Recent link checks, newest first"
        :rows="work?.linkChecks.recent ?? []"
        empty-text="No link check has finished yet."
        test-id="recent-links"
      />
    </section>
  </section>

  <p><NuxtLink to="/admin/recordings">Recording channels</NuxtLink></p>
  <p><NuxtLink to="/admin/backfill">Recordings backfill</NuxtLink></p>
  <p><NuxtLink to="/admin/transcription">Transcription</NuxtLink></p>

  <template v-if="email">
    <h2>Email</h2>
    <DetailList
      data-testid="email"
      :items="[
        {
          label: 'Sent this month',
          value: `${email.month.total} of ${email.included} included (${email.month.sent.notice} notices, ${email.month.sent.confirmation} confirmations, ${email.month.sent.alert} alerts, ${email.month.sent['sign-in']} sign-in links, ${email.month.sent.decision} decisions)`,
        },
        { label: 'Failed this month', value: String(email.month.failed) },
        {
          label: 'Subscriptions',
          value: `${email.subscriptions.confirmed} confirmed, ${email.subscriptions.pending} awaiting confirmation`,
        },
      ]"
    />
    <p class="text-muted">
      Past the included emails, Cloudflare charges $0.35 per 1,000.
    </p>
  </template>

  <button type="button" class="button" @click="signOut">Sign out</button>
</template>

<style scoped>
.background-section {
  margin-top: var(--space-4);
  padding-top: var(--space-2);
  border-top: var(--border-strong);
}

.background-section h3 {
  margin-top: 0;
}

.background-section h4 {
  margin: var(--space-3) 0 var(--space-1);
  font-size: var(--text-base);
}

.background-section__action {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  align-items: center;
}

.budget-stop {
  color: var(--color-ink-muted);
}
</style>
