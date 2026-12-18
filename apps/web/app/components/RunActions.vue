<script setup lang="ts">
import type { AdminJobRow } from "~/utils/admin-work";

/**
 * The Activity run page's actions: Retry, Cancel or Stop, and Mark failed
 * for a stuck run, each with the reason when it isn't offered.
 */
const props = defineProps<{
  run: Pick<AdminJobRow, "id" | "kind" | "status">;
  actions: {
    retry: string | null;
    cancel: string | null;
    markFailed: string | null;
  };
  backfillSourceId: string | null;
}>();
const emit = defineEmits<{ changed: [] }>();

type Action = "retry" | "cancel" | "mark-failed";
const busy = ref<Action | null>(null);
const message = ref("");
const failure = ref("");
const newRunId = ref<string | null>(null);

const stopping = computed(() => props.run.status === "running");
const cancelLabel = computed(() =>
  stopping.value ? "Stop this import" : "Cancel this run",
);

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
 * Posts one action and says how it went.
 * @param action The action's route.
 * @param done What to say when it worked.
 * @param fallback What to say when it failed for no given reason.
 * @returns Nothing.
 */
async function act(
  action: Action,
  done: string,
  fallback: string,
): Promise<void> {
  busy.value = action;
  message.value = "";
  failure.value = "";
  try {
    const result = await $fetch<{ retryRunId?: string }>(
      `/api/admin/activity/${props.run.id}/${action}`,
      { method: "POST" },
    );
    newRunId.value = result.retryRunId ?? null;
    message.value = done;
  } catch (caught) {
    failure.value = errorMessage(caught, fallback);
  } finally {
    busy.value = null;
    emit("changed");
  }
}

const reasons = computed(() => {
  const { retry, cancel, markFailed } = props.actions;
  const list: { key: string; text: string }[] = [];
  if (retry)
    list.push({ key: "retry", text: `Retry isn't available. ${retry}` });
  if (cancel && cancel !== retry) {
    list.push({ key: "cancel", text: `Cancel isn't available. ${cancel}` });
  }
  if (markFailed && markFailed !== retry && markFailed !== cancel) {
    list.push({
      key: "mark-failed",
      text: `Mark failed isn't available. ${markFailed}`,
    });
  }
  return list;
});
</script>

<template>
  <section aria-labelledby="run-actions-heading" data-testid="run-actions">
    <h2 id="run-actions-heading">Actions</h2>
    <p
      v-if="
        props.actions.retry === null ||
        props.actions.cancel === null ||
        props.actions.markFailed === null
      "
      class="run-actions"
    >
      <button
        v-if="props.actions.retry === null"
        type="button"
        class="button"
        :disabled="busy !== null"
        data-testid="retry-run"
        @click="
          act(
            'retry',
            'Retry queued. It will start within a minute or two.',
            'The retry couldn\'t be queued.',
          )
        "
      >
        Retry
      </button>
      <button
        v-if="props.actions.cancel === null"
        type="button"
        class="button button--secondary"
        :disabled="busy !== null"
        data-testid="cancel-run"
        @click="
          act(
            'cancel',
            stopping
              ? 'Stop requested. The import stops after the meeting in progress.'
              : 'Cancelled. This run won\'t start.',
            'The run couldn\'t be cancelled.',
          )
        "
      >
        {{ cancelLabel }}
      </button>
      <button
        v-if="props.actions.markFailed === null"
        type="button"
        class="button button--secondary"
        :disabled="busy !== null"
        data-testid="mark-failed-run"
        @click="
          act(
            'mark-failed',
            'Marked failed. A new run can start now.',
            'The run couldn\'t be marked failed.',
          )
        "
      >
        Mark failed
      </button>
    </p>
    <ul class="run-reasons">
      <li
        v-for="reason in reasons"
        :key="reason.key"
        :data-testid="`${reason.key}-unavailable`"
      >
        {{ reason.text }}
      </li>
    </ul>
    <p v-if="props.backfillSourceId">
      <NuxtLink
        :to="`/admin/sources/${props.backfillSourceId}#backfills-heading`"
        data-testid="backfill-link"
        >Open this source's backfills</NuxtLink
      >
    </p>
    <p role="status" data-testid="action-status">
      {{ message }}
      <NuxtLink v-if="newRunId" :to="`/admin/activity/${newRunId}`"
        >Open the new run</NuxtLink
      >
    </p>
    <p v-if="failure" role="alert" data-testid="action-error">
      {{ failure }}
    </p>
  </section>
</template>

<style scoped>
.run-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.run-reasons {
  padding-left: 0;
  color: var(--color-ink-muted);
  list-style: none;
}
</style>
