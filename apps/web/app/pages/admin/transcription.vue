<script setup lang="ts">
const adminTime = useAdminTime();
const { data, refresh } = await useFetch("/api/admin/transcription");

useHead({
  title: "Transcription",
  meta: [{ name: "robots", content: "noindex" }],
});

const engines = [
  {
    id: "workers-ai",
    label: "Whisper on Cloudflare Workers AI",
    about:
      "Runs in the cloud within the daily and monthly minutes budget. Always available, but the least accurate.",
  },
  {
    id: "cohere-api",
    label: "Cohere Transcribe 2, through Cohere's API",
    about:
      "Needs the COHERE_API_KEY secret on the ingest Worker. Cohere's trial keys are free but rate-limited.",
  },
  {
    id: "worker",
    label: "A transcription worker, such as your own Mac",
    about:
      "Jobs wait in a queue until a worker below asks for them. It prefers Internet Archive MP3s and can fetch a public YouTube recording directly when no MP3 exists. Update installed workers by rerunning setup.",
  },
] as const;

const engineLabels: Record<string, string> = Object.fromEntries(
  engines.map((e) => [e.id, e.label]),
);
const id = useId();
const chosen = ref(data.value?.engine ?? "workers-ai");
const message = ref("");

const columns = [
  { key: "youtubeId", label: "Recording" },
  { key: "status", label: "Status" },
  { key: "audioSource", label: "Audio" },
  { key: "engine", label: "Engine" },
  { key: "model", label: "Model" },
  { key: "when", label: "Last change" },
];
const workerColumns = [
  { key: "name", label: "Computer" },
  { key: "lastSeenAt", label: "Last asked for work" },
  { key: "actions", label: "Actions" },
];

/**
 * Formats seconds of audio as hours.
 * @param seconds Seconds.
 * @returns Such as "3.5 h".
 */
function hours(seconds: number): string {
  return `${(seconds / 3600).toFixed(1)} h`;
}

/** Saves the chosen engine. */
async function saveEngine(): Promise<void> {
  await $fetch("/api/admin/transcription/engine", {
    method: "PUT",
    body: { engine: chosen.value },
  });
  message.value = `New jobs now go to: ${engineLabels[chosen.value]}.`;
  await refresh();
}

/** Queues machine transcripts made by other engines for the chosen one. */
async function requeue(): Promise<void> {
  const { queued } = await $fetch("/api/admin/transcription/requeue", {
    method: "POST",
  });
  message.value = `${queued} recordings queued for ${engineLabels[data.value?.engine ?? ""] ?? "the chosen engine"}.`;
  await refresh();
}

/**
 * Revokes a worker's token.
 * @param workerId The worker.
 */
async function revoke(workerId: string): Promise<void> {
  await $fetch(`/api/admin/transcription/workers/${workerId}`, {
    method: "DELETE",
  });
  message.value = "Revoked. Its jobs go back to the queue within an hour.";
  await refresh();
}
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Transcription' }]"
  />
  <PageHeading title="Transcription">
    <p>
      Recordings are transcribed from their Internet Archive audio when there is
      an MP3. An updated transcription worker can also fetch a public YouTube
      recording directly when the Archive has no audio. Choose what does it.
      Each transcript records the model and source URL. Redoing one replaces its
      text.
    </p>
  </PageHeading>
  <p role="status" data-testid="transcription-status">{{ message }}</p>

  <form v-if="data" class="engine-form" @submit.prevent="saveEngine">
    <fieldset>
      <legend>Engine for new jobs</legend>
      <div v-for="engine in engines" :key="engine.id" class="choice">
        <input
          :id="`${id}-${engine.id}`"
          v-model="chosen"
          type="radio"
          name="engine"
          :value="engine.id"
          :aria-describedby="`${id}-${engine.id}-about`"
        />
        <label :for="`${id}-${engine.id}`">{{ engine.label }}</label>
        <p :id="`${id}-${engine.id}-about`" class="hint">{{ engine.about }}</p>
      </div>
    </fieldset>
    <button type="submit" class="button">Save engine</button>
  </form>

  <h2>Redo existing transcripts</h2>
  <p>
    Queues every machine transcript made by another engine to be made again by
    the saved engine, replacing their text.
  </p>
  <button type="button" class="button button--secondary" @click="requeue">
    Redo with the saved engine
  </button>

  <SpeakerLabelRedo @queued="refresh" />

  <h2>Transcription workers</h2>
  <p>
    A worker is a computer that asks this site for jobs, downloads the audio
    from the Internet Archive or, when no MP3 exists, from one public YouTube
    video, transcribes it, and sends back the text. It keeps no media. It only
    makes outgoing requests, so it needs no open ports. On an Apple Silicon Mac
    with <code>uv</code> and <code>ffmpeg</code> installed, run this command
    from a checkout of this repository:
  </p>
  <pre
    class="setup-command"
  ><code data-testid="setup-command">uv run --project tools/transcribe-worker omp-transcribe setup</code></pre>
  <p>
    The command opens this site in your browser. Sign in as an admin and approve
    the code shown by the command. It stores the worker credential in macOS
    Keychain and installs a background agent that starts when you log in. No
    script download, PLIST edit, file copy, or token copy is needed.
  </p>
  <p>
    Already installed a worker? Pull the latest changes from this repository and
    rerun the same setup command. It reuses the valid credential, installs the
    YouTube audio support, and restarts the background worker. Pass the same
    <code>--model</code> option if you chose a custom model.
  </p>
  <p>
    Use the same command with <code>status</code>, <code>logs --follow</code>,
    or <code>uninstall</code> in place of <code>setup</code> to check, follow,
    or remove the worker. See the
    <a
      href="https://github.com/open-minutes-project/open-minutes-app/tree/main/tools/transcribe-worker#readme"
      >worker guide</a
    >
    for options and operating details.
  </p>
  <DataTable
    v-if="data?.workers.length"
    caption="Transcription workers"
    :columns="workerColumns"
    :rows="data.workers"
    row-key="id"
    row-header="name"
  >
    <template #cell-lastSeenAt="{ row }">
      {{ row.lastSeenAt ? adminTime(row.lastSeenAt) : "Never" }}
    </template>
    <template #cell-actions="{ row }">
      <AppTag v-if="row.revokedAt" tone="gray">Revoked</AppTag>
      <button
        v-else
        type="button"
        class="button button--secondary"
        @click="revoke(row.id)"
      >
        Revoke<span class="visually-hidden"> {{ row.name }}</span>
      </button>
    </template>
  </DataTable>
  <p v-else-if="data" data-testid="no-workers">
    No workers yet. Run the setup command above to connect one.
  </p>

  <h2>Jobs</h2>
  <ul v-if="data?.counts.length" data-testid="job-counts">
    <li v-for="c in data.counts" :key="`${c.engine}-${c.status}`">
      {{ engineLabels[c.engine] }}: {{ c.jobs }} {{ c.status }} ({{
        hours(c.seconds)
      }})
    </li>
  </ul>
  <DataTable
    v-if="data?.recent.length"
    caption="Latest jobs"
    :columns="columns"
    :rows="data.recent"
    row-key="youtubeId"
    row-header="youtubeId"
  >
    <template #cell-youtubeId="{ row }">
      <a :href="`https://www.youtube.com/watch?v=${row.youtubeId}`">{{
        row.youtubeId
      }}</a>
    </template>
    <template #cell-status="{ row }">
      <JobStatusTag
        :status="row.status === 'done' ? 'succeeded' : row.status"
      />
      <template v-if="row.error"><br />{{ row.error }}</template>
    </template>
    <template #cell-engine="{ row }">
      {{ engineLabels[row.engine]
      }}<template v-if="row.workerName"> ({{ row.workerName }})</template>
    </template>
    <template #cell-audioSource="{ row }">
      {{ row.audioSource === "youtube" ? "YouTube" : "Internet Archive" }}
    </template>
    <template #cell-model="{ row }">{{ row.model ?? "" }}</template>
    <template #cell-when="{ row }">
      {{ adminTime(row.finishedAt ?? row.startedAt) }}
    </template>
  </DataTable>
  <p v-else data-testid="no-transcription-jobs">No jobs yet.</p>
</template>

<style scoped>
.engine-form {
  max-width: 40rem;
  margin-bottom: var(--space-4);
}

fieldset {
  border: 0;
  padding: 0;
  margin: 0 0 var(--space-3);
}

legend {
  font-weight: var(--weight-strong);
  margin-bottom: var(--space-2);
}

.choice {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: var(--space-1);
  align-items: baseline;
  margin-bottom: var(--space-2);
}

.choice label {
  font-weight: var(--weight-strong);
}

.hint {
  grid-column: 2;
  margin: 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.setup-command {
  max-width: 48rem;
  margin-bottom: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: var(--border-strong);
  background: var(--color-paper-muted);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.setup-command code {
  font-size: var(--text-sm);
}
</style>
