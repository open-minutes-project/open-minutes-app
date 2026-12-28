<script setup lang="ts">
/**
 * The admin transcription page's list of public bodies whose machine
 * transcripts have no speaker labels, with a confirmed redo for each.
 */
const emit = defineEmits<{ queued: [] }>();

const { data, refresh } = await useFetch("/api/admin/transcription/unlabeled");

const columns = [
  { key: "name", label: "Public body" },
  { key: "recordings", label: "Recordings", numeric: true },
  { key: "active", label: "In progress", numeric: true },
  { key: "audio", label: "Audio" },
  { key: "actions", label: "Actions" },
];

/** The body whose redo is waiting for a yes. */
const confirming = ref<string | null>(null);
const sending = ref(false);
const message = ref("");
const failure = ref("");

/**
 * How much audio a body's recordings hold.
 * @param body The body's totals.
 * @param body.audioSeconds The known length.
 * @param body.unknownLength How many recordings have no known length.
 * @returns Such as "12.5 h, plus 3 of unknown length".
 */
function audio(body: { audioSeconds: number; unknownLength: number }): string {
  const known = `${(body.audioSeconds / 3600).toFixed(1)} h`;
  if (!body.unknownLength) return known;
  return body.audioSeconds
    ? `${known}, plus ${body.unknownLength} of unknown length`
    : "Unknown length";
}

/**
 * Queues a body's recordings to be transcribed again.
 * @param bodyId The body.
 * @param name Its name, for the message.
 */
async function redo(bodyId: string, name: string): Promise<void> {
  sending.value = true;
  message.value = "";
  failure.value = "";
  try {
    const { queued, remaining } = await $fetch(
      "/api/admin/transcription/redo",
      { method: "POST", body: { bodyId } },
    );
    message.value =
      `${queued} ${queued === 1 ? "recording" : "recordings"} queued for ${name}.` +
      (remaining ? ` ${remaining} more can be queued next.` : "");
    emit("queued");
  } catch (caught) {
    failure.value =
      (caught as { data?: { statusMessage?: string } }).data?.statusMessage ??
      "The recordings couldn't be queued.";
  } finally {
    confirming.value = null;
    sending.value = false;
    await refresh();
  }
}
</script>

<template>
  <section aria-labelledby="speaker-label-redo-heading">
    <h2 id="speaker-label-redo-heading">Redo with speaker labels</h2>
    <p>
      These public bodies have machine transcripts without speaker labels. A
      transcription worker can make them again with “Speaker 1”, “Speaker 2” and
      so on, after any new recordings. Each new transcript replaces the old
      text, and links to a paragraph in it may stop working.
    </p>
    <p role="status" data-testid="redo-status">{{ message }}</p>
    <p v-if="failure" role="alert">{{ failure }}</p>
    <p v-if="data && !data.workerReady" data-testid="redo-no-worker">
      Connect a transcription worker below to redo them.
    </p>
    <DataTable
      v-if="data?.bodies.length"
      caption="Transcripts without speaker labels"
      :columns="columns"
      :rows="data.bodies"
      row-key="id"
      row-header="name"
    >
      <template #cell-name="{ row }">
        {{ row.name }}, {{ row.jurisdiction }}
      </template>
      <template #cell-audio="{ row }">{{ audio(row) }}</template>
      <template #cell-actions="{ row }">
        <template v-if="row.recordings === row.active">All queued</template>
        <div v-else-if="confirming === row.id" class="redo-confirm">
          <p>Queued recordings can't be canceled. Redo them?</p>
          <button
            type="button"
            class="button"
            :disabled="sending"
            @click="redo(row.id, row.name)"
          >
            Yes, queue {{ Math.min(100, row.recordings - row.active) }}
          </button>
          <button
            type="button"
            class="button button--secondary"
            :disabled="sending"
            @click="confirming = null"
          >
            No
          </button>
        </div>
        <button
          v-else
          type="button"
          class="button button--secondary"
          :disabled="!data.workerReady || sending"
          @click="confirming = row.id"
        >
          Redo<span class="visually-hidden"> {{ row.name }}</span>
        </button>
      </template>
    </DataTable>
    <p v-else-if="data" data-testid="redo-none">
      Every machine transcript has speaker labels.
    </p>
  </section>
</template>

<style scoped>
.redo-confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.redo-confirm p {
  flex-basis: 100%;
  margin: 0;
}
</style>
