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
      "Jobs wait in a queue until a worker below asks for them. Nothing runs while no worker is on.",
  },
] as const;

const engineLabels: Record<string, string> = Object.fromEntries(
  engines.map((e) => [e.id, e.label]),
);
const id = useId();
const chosen = ref(data.value?.engine ?? "workers-ai");
const message = ref("");
const workerName = ref("");
const newToken = ref("");
const issues = ref<string[]>([]);

const columns = [
  { key: "youtubeId", label: "Recording" },
  { key: "status", label: "Status" },
  { key: "engine", label: "Engine" },
  { key: "model", label: "Model" },
  { key: "when", label: "Last change" },
];
const workerColumns = [
  { key: "name", label: "Computer" },
  { key: "lastSeenAt", label: "Last asked for work" },
  { key: "actions", label: "Actions" },
];

const statusTone = {
  queued: "gray",
  running: "yellow",
  done: "green",
  failed: "red",
} as const;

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

/** Adds a worker and shows its token once. */
async function addWorker(): Promise<void> {
  issues.value = [];
  try {
    const created = await $fetch("/api/admin/transcription/workers", {
      method: "POST",
      body: { name: workerName.value },
    });
    newToken.value = created.token;
    workerName.value = "";
    await refresh();
  } catch (caught) {
    const body = (caught as { data?: { data?: { issues?: string[] } } }).data;
    issues.value = body?.data?.issues ?? ["The worker couldn't be added."];
  }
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
      Recordings without captions are transcribed from their Internet Archive
      audio. Choose what does it. Each transcript records the model that made
      it, and redoing one adds a new version, so the old text is kept.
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
    the saved engine. Recordings with caption files aren't affected.
  </p>
  <button type="button" class="button button--secondary" @click="requeue">
    Redo with the saved engine
  </button>

  <h2>Transcription workers</h2>
  <p>
    A worker is a computer that asks this site for jobs, downloads the audio
    from the Internet Archive, transcribes it, and sends back the text. It needs
    no open ports. Setup:
    <a
      href="https://github.com/htunnicliff/public-meetings-app/tree/main/tools/transcribe-worker#readme"
      >tools/transcribe-worker</a
    >.
  </p>
  <div v-if="newToken" class="token" role="alert" data-testid="worker-token">
    <p>
      <strong>Copy this token now.</strong> It won't be shown again. Pass it to
      the worker with <code>--token</code>.
    </p>
    <p>
      <code>{{ newToken }}</code>
    </p>
  </div>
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
  <form class="worker-form" @submit.prevent="addWorker">
    <div v-if="issues.length" role="alert">
      <ul>
        <li v-for="issue in issues" :key="issue">{{ issue }}</li>
      </ul>
    </div>
    <FormField
      v-slot="{ id: fieldId }"
      label="Computer's name"
      hint="Such as “Hunter's Mac”."
    >
      <input :id="fieldId" v-model="workerName" type="text" required />
    </FormField>
    <button type="submit" class="button">Add worker</button>
  </form>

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
      <AppTag :tone="statusTone[row.status]">{{ row.status }}</AppTag>
      <template v-if="row.error"><br />{{ row.error }}</template>
    </template>
    <template #cell-engine="{ row }">
      {{ engineLabels[row.engine]
      }}<template v-if="row.workerName"> ({{ row.workerName }})</template>
    </template>
    <template #cell-model="{ row }">{{ row.model ?? "" }}</template>
    <template #cell-when="{ row }">
      {{ adminTime(row.finishedAt ?? row.startedAt) }}
    </template>
  </DataTable>
  <p v-else data-testid="no-transcription-jobs">No jobs yet.</p>
</template>

<style scoped>
.engine-form,
.worker-form {
  max-width: 40rem;
  margin-bottom: var(--space-4);
}

fieldset {
  border: 0;
  padding: 0;
  margin: 0 0 var(--space-3);
}

legend {
  font-weight: 700;
  margin-bottom: var(--space-2);
}

.choice {
  margin-bottom: var(--space-2);
}

.choice label {
  font-weight: 700;
  margin-left: var(--space-1);
}

.hint {
  margin: 0 0 0 var(--space-4);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.token {
  padding: var(--space-2);
  border-left: 0.25rem solid var(--color-highlight);
  margin-bottom: var(--space-3);
  overflow-wrap: anywhere;
}
</style>
