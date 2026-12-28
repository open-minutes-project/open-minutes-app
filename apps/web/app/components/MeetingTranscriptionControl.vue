<script setup lang="ts">
import type { JobStatus } from "~/utils/admin-work";

import type { TranscriptStatus } from "./TranscriptStatusTag.vue";

interface MeetingTranscriptionState {
  meetingId: string;
  meeting: {
    id: string;
    title: string;
    startAt: string;
    timeZone: string;
    path: string;
  };
  transcriptStatus: TranscriptStatus;
  existingTranscript: {
    id: string;
    origin: "official" | "platform_captions" | "machine";
    model: string | null;
    title: string | null;
  } | null;
  recording: {
    artifactId: string;
    youtubeId: string;
    sequence: number;
    captionCheck: {
      outcome: "captions" | "no_captions" | "not_archived" | "failed";
      checkedAt: string;
      archiveItem: string | null;
      audioFile: string | null;
    } | null;
    transcriptionJob: {
      status: "queued" | "running" | "done" | "failed";
      engine: string;
      error: string | null;
      jobRunId: string | null;
    } | null;
  } | null;
  latestRequest: {
    id: string;
    status: JobStatus;
    trigger: "schedule" | "manual";
    requestedBy: { id: string; name: string; email: string } | null;
    summary: Record<string, unknown>;
    error: string | null;
    queuedAt: string;
    startedAt: string | null;
    finishedAt: string | null;
  } | null;
  eligible: boolean;
  unavailableReason: string | null;
  plannedAudioSource: "archive" | "youtube" | null;
  redo: "add_labels" | "again" | null;
}

const props = defineProps<{ meetingId: string }>();
const adminTime = useAdminTime();
const { can } = useViewer();
const allowed = computed(() => can("admin:tools"));

const { data: state, refresh } = await useFetch<MeetingTranscriptionState>(
  () =>
    `/api/admin/meetings/${encodeURIComponent(props.meetingId)}/transcription`,
  {
    key: `meeting-transcription-${props.meetingId}`,
    immediate: allowed.value,
  },
);

watch(allowed, async (isAllowed) => {
  if (isAllowed && !state.value) await refresh();
});

const ready = ref(false);
onMounted(() => {
  ready.value = true;
});
const requesting = ref(false);
const statusMessage = ref("");
const requestError = ref("");
let pollTimer: ReturnType<typeof setTimeout> | undefined;

const active = computed(
  () =>
    state.value?.latestRequest?.status === "queued" ||
    state.value?.latestRequest?.status === "running" ||
    state.value?.recording?.transcriptionJob?.status === "queued" ||
    state.value?.recording?.transcriptionJob?.status === "running",
);

const requestLabel = computed(() =>
  state.value?.latestRequest?.status === "failed" ||
  state.value?.latestRequest?.status === "partial"
    ? "Retry transcription"
    : "Transcribe recording",
);

const requesterLabel = computed(() => {
  const requester = state.value?.latestRequest?.requestedBy;
  if (!requester) return "An admin";
  return requester.name || requester.email;
});

const pauseReason = computed(() =>
  state.value?.latestRequest
    ? adminJobBudgetPause(state.value.latestRequest.summary)
    : null,
);

/** Stops the current polling timer, if any. */
function stopPolling(): void {
  if (pollTimer !== undefined) {
    clearTimeout(pollTimer);
    pollTimer = undefined;
  }
}

/** Polls the admin endpoint only while a request or recording job is active. */
function schedulePolling(): void {
  stopPolling();
  if (!import.meta.client || !active.value) return;
  pollTimer = setTimeout(async () => {
    try {
      await refresh();
    } catch {
      // Keep the last known state; the next poll can recover.
    } finally {
      schedulePolling();
    }
  }, 5000);
}

watch(active, schedulePolling);
onMounted(schedulePolling);
onBeforeUnmount(stopPolling);

/**
 * Sends a request, then reports how it went.
 * @param send Sends it and brings the state up to date.
 * @param done What to say when it worked.
 */
async function submit(send: () => Promise<void>, done: string): Promise<void> {
  requesting.value = true;
  statusMessage.value = "";
  requestError.value = "";
  try {
    await send();
    statusMessage.value = done;
    schedulePolling();
  } catch (caught) {
    const error = caught as {
      data?: { statusMessage?: string; data?: { error?: string } };
    };
    requestError.value =
      error.data?.data?.error ??
      error.data?.statusMessage ??
      "The transcription couldn't be requested.";
    await refresh().catch(() => {});
  } finally {
    requesting.value = false;
  }
}

/** Requests the latest targeted transcription for this meeting. */
async function requestTranscription(): Promise<void> {
  await submit(async () => {
    state.value = await $fetch<MeetingTranscriptionState>(
      `/api/admin/meetings/${encodeURIComponent(props.meetingId)}/transcription`,
      { method: "POST" },
    );
  }, "Transcription requested. It will start within a minute or two.");
}

/** Whether a redo of a labeled transcript is waiting for a yes. */
const confirmingRedo = ref(false);

/** Asks a worker to make the transcript again with speaker labels. */
async function redo(): Promise<void> {
  const again = state.value?.redo === "again";
  confirmingRedo.value = false;
  await submit(async () => {
    await $fetch("/api/admin/transcription/redo", {
      method: "POST",
      body: { meetingId: props.meetingId, again },
    });
    await refresh();
  }, "Redo requested. A transcription worker will do it after any new recordings.");
}
</script>

<template>
  <section
    v-if="state"
    class="meeting-transcription"
    aria-labelledby="meeting-transcription-heading"
    data-testid="meeting-transcription"
  >
    <h3 id="meeting-transcription-heading">Transcribe recording</h3>

    <p>
      Transcript state:
      {{ transcriptStatusLabels[state.transcriptStatus] }}.
    </p>

    <p v-if="state.existingTranscript" data-testid="transcript-exists">
      This meeting already has a transcript.
      <template v-if="state.existingTranscript.model">
        Made by {{ transcriptModelLabel(state.existingTranscript.model) }}.
      </template>
    </p>

    <div
      v-if="state.latestRequest"
      class="meeting-transcription__request"
      data-testid="latest-transcription-request"
    >
      <p>
        Latest request:
        <JobStatusTag :status="state.latestRequest.status" />, requested by
        {{ requesterLabel }} {{ adminTime(state.latestRequest.queuedAt) }}.
      </p>
      <p
        v-if="state.recording?.transcriptionJob?.status === 'queued'"
        class="text-muted"
      >
        Waiting for a transcription worker to ask for work.
      </p>
      <p v-if="pauseReason" class="budget-pause">
        <AppTag tone="yellow">Paused by budget</AppTag>
        {{ pauseReason }}
      </p>
      <p
        v-if="state.latestRequest.error"
        class="meeting-transcription__error"
        role="alert"
        data-testid="transcription-error"
      >
        <strong>Transcription failed:</strong> {{ state.latestRequest.error }}
      </p>
      <p v-if="state.latestRequest.status === 'succeeded'">
        Transcription finished
        <template v-if="state.latestRequest.finishedAt">
          {{ adminTime(state.latestRequest.finishedAt) }}</template
        >.
      </p>
    </div>

    <p v-if="!state.existingTranscript && active" class="text-muted">
      This request is in progress. You can leave this page; it keeps running.
    </p>

    <button
      v-if="state.eligible && !active"
      type="button"
      class="button"
      :disabled="!ready || requesting"
      data-testid="request-transcription"
      @click="requestTranscription"
    >
      {{ requestLabel }}
    </button>

    <template v-if="state.redo === 'add_labels' && !active">
      <p data-testid="redo-explanation">
        Its machine transcript has no speaker labels. Redoing it adds them, but
        replaces the text, and links to a paragraph in it may stop working.
      </p>
      <button
        type="button"
        class="button button--secondary"
        :disabled="!ready || requesting"
        data-testid="redo-with-labels"
        @click="redo"
      >
        Redo with speaker labels
      </button>
    </template>

    <template v-else-if="state.redo === 'again' && !active">
      <p data-testid="redo-explanation">
        Its machine transcript has speaker labels. Redoing it makes the text and
        labels again. Speaker names people confirmed are lost, and links to a
        paragraph in it may stop working.
      </p>
      <button
        v-if="!confirmingRedo"
        type="button"
        class="button button--secondary"
        :disabled="!ready || requesting"
        data-testid="redo-again"
        @click="confirmingRedo = true"
      >
        Redo transcript
      </button>
      <div v-else class="redo-confirm">
        <p>A queued redo can't be canceled. Replace this transcript?</p>
        <button
          type="button"
          class="button"
          :disabled="requesting"
          @click="redo"
        >
          Yes, redo it
        </button>
        <button
          type="button"
          class="button button--secondary"
          @click="confirmingRedo = false"
        >
          No
        </button>
      </div>
    </template>

    <p
      v-if="
        state.eligible &&
        !state.existingTranscript &&
        !active &&
        state.plannedAudioSource === 'youtube'
      "
      class="text-muted"
      data-testid="transcription-youtube-source"
    >
      The Internet Archive has no MP3 of this recording. A transcription worker
      will fetch its public YouTube audio directly and discard the temporary
      file after transcribing it.
    </p>

    <p
      v-else-if="
        !state.existingTranscript && !active && state.unavailableReason
      "
      class="text-muted"
      data-testid="transcription-unavailable"
    >
      {{ state.unavailableReason }}
    </p>

    <p role="status" data-testid="transcription-status">
      {{ statusMessage }}
    </p>
    <p v-if="requestError" role="alert">{{ requestError }}</p>
  </section>
</template>

<style scoped>
.meeting-transcription {
  padding-top: var(--space-2);
  border-top: 1px solid var(--color-border);
}

.meeting-transcription h3 {
  margin-top: 0;
}

.meeting-transcription__error {
  padding-left: var(--space-2);
  border-left: 4px solid var(--tag-red-fg);
}

.redo-confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.redo-confirm p {
  flex-basis: 100%;
  margin: 0;
}

.budget-pause {
  color: var(--color-ink-muted);
}
</style>
