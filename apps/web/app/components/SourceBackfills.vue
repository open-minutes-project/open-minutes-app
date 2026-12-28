<script setup lang="ts">
/**
 * A source's history imports (issue #143): start one between two dates, see
 * how far each has got, and pause, resume or cancel it. The ingest Worker
 * imports a chunk of dates at a time, newest first.
 */
import type { BackfillSummary } from "@pma/db";

const props = defineProps<{
  sourceId: string;
  enabled: boolean;
  /** Routine runs never list before this date. */
  earliestDate: string | null;
  backfills: BackfillSummary[];
}>();

const emit = defineEmits<{ changed: [] }>();

const adminTime = useAdminTime();
const locale = useLocale();
const day = (date: string): string => formatDate(date, locale);

const form = reactive({ from: "", to: "" });
const issues = ref<string[]>([]);
const message = ref("");
const busy = ref(false);

const open = computed(() =>
  props.backfills.find((b) => b.status === "active" || b.status === "paused"),
);

const statusTags: Record<
  BackfillSummary["status"],
  { label: string; look: StatusLook }
> = {
  active: { label: "Importing", look: "blue" },
  paused: { label: "Paused", look: "yellow" },
  done: { label: "Done", look: "plain" },
  failed: { label: "Failed", look: "red" },
  cancelled: { label: "Cancelled", look: "muted" },
};

/**
 * Says who or what started a backfill.
 * @param b The backfill.
 * @returns The end of the "Started" sentence.
 */
function startedBy(b: BackfillSummary): string {
  if (b.recheck) return "automatically, as a weekly recheck";
  return b.requestedBy ? `by ${b.requestedBy}` : "by a migration";
}

/**
 * Reads a failed request's problems.
 * @param error What `$fetch` threw.
 * @returns Lines to show.
 */
function problems(error: unknown): string[] {
  const data = (error as { data?: { data?: { issues?: string[] } } }).data;
  const status = (error as { statusMessage?: string }).statusMessage;
  return data?.data?.issues ?? [status ?? "Something went wrong. Try again."];
}

/** Starts a backfill of the dates in the form. */
async function start(): Promise<void> {
  busy.value = true;
  issues.value = [];
  try {
    await $fetch(`/api/admin/sources/${props.sourceId}/backfills`, {
      method: "POST",
      body: { from: form.from, to: form.to },
    });
    message.value = "Backfill started. Its first chunk is queued.";
    emit("changed");
  } catch (error) {
    issues.value = problems(error);
  } finally {
    busy.value = false;
  }
}

/**
 * Pauses, resumes or cancels a backfill.
 * @param id The backfill.
 * @param action What to do.
 */
async function act(
  id: string,
  action: "pause" | "resume" | "cancel",
): Promise<void> {
  busy.value = true;
  try {
    await $fetch(`/api/admin/backfills/${id}/${action}`, { method: "POST" });
    message.value = {
      pause: "Paused. The chunk in progress finishes first.",
      resume: "Resumed. The next chunk is queued.",
      cancel: "Cancelled. Meetings already imported stay.",
    }[action];
    emit("changed");
  } catch (error) {
    message.value = problems(error).join(" ");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section aria-labelledby="backfills-heading" data-testid="backfills">
    <h2 id="backfills-heading">History</h2>
    <p>
      Routine runs import recent meetings. A backfill imports older ones a chunk
      of dates at a time, newest first, with a pause between chunks so other
      imports keep running. Once a week, a recheck reads the last six months
      again for late minutes and replaced files.
      <template v-if="earliestDate">
        This source goes back to {{ day(earliestDate) }}.
      </template>
    </p>

    <ul v-if="backfills.length" class="backfills">
      <li v-for="b in backfills" :key="b.id" class="backfill">
        <p class="backfill__title">
          <StatusLabel :look="statusTags[b.status].look"
            >{{ statusTags[b.status].label }}:</StatusLabel
          >
          {{ day(b.rangeFrom) }} to {{ day(b.rangeTo) }}
        </p>
        <progress
          :aria-label="`Backfill progress, ${day(b.rangeFrom)} to ${day(b.rangeTo)}`"
          :value="Math.round(b.progress * 100)"
          max="100"
        >
          {{ Math.round(b.progress * 100) }}%
        </progress>
        <p class="backfill__facts">
          {{ Math.round(b.progress * 100) }}% done<template
            v-if="b.status === 'active' || b.status === 'paused'"
            >, through {{ day(b.cursor) }} next ({{ b.chunkDays }}
            {{ b.chunkDays === 1 ? "day" : "days" }} a chunk{{
              b.chunkActive ? ", one under way" : ""
            }})</template
          >. {{ b.chunksDone }} {{ b.chunksDone === 1 ? "chunk" : "chunks" }},
          {{ b.meetingsCreated }} new and {{ b.meetingsUpdated }} updated
          meetings<template v-if="b.meetingsFailed">
            , {{ b.meetingsFailed }} failed</template
          >. Started {{ adminTime(b.createdAt) }} {{ startedBy(b) }}.
        </p>
        <p v-if="b.lastError" class="backfill__error">
          Last problem: {{ b.lastError }}
        </p>
        <p
          v-if="['active', 'paused', 'failed'].includes(b.status)"
          class="actions"
        >
          <button
            v-if="b.status === 'active'"
            type="button"
            class="button button--secondary"
            :disabled="busy"
            @click="act(b.id, 'pause')"
          >
            Pause
          </button>
          <button
            v-else
            type="button"
            class="button button--secondary"
            :disabled="busy || !enabled"
            @click="act(b.id, 'resume')"
          >
            Resume
          </button>
          <button
            type="button"
            class="button button--secondary"
            :disabled="busy"
            @click="act(b.id, 'cancel')"
          >
            Cancel backfill
          </button>
        </p>
      </li>
    </ul>
    <p v-else>No backfills yet.</p>

    <form v-if="!open && enabled" class="start" @submit.prevent="start">
      <h3>Import older meetings</h3>
      <div v-if="issues.length" class="backfill__error" role="alert">
        <ul>
          <li v-for="issue in issues" :key="issue">{{ issue }}</li>
        </ul>
      </div>
      <div class="start__dates">
        <FormField v-slot="field" label="From">
          <input
            :id="field.id"
            v-model="form.from"
            type="date"
            required
            :aria-describedby="field.describedby"
          />
        </FormField>
        <FormField v-slot="field" label="To">
          <input
            :id="field.id"
            v-model="form.to"
            type="date"
            required
            :aria-describedby="field.describedby"
          />
        </FormField>
      </div>
      <button type="submit" class="button" :disabled="busy">
        Start backfill
      </button>
    </form>
    <p role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
.backfills {
  display: grid;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.backfill {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
}

.backfill__title {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
  margin: 0 0 var(--space-1);
  font-weight: 700;
}

.backfill progress {
  width: 100%;
  accent-color: var(--color-link);
}

.backfill__facts {
  margin: var(--space-1) 0;
  font-size: var(--text-sm);
}

.backfill__error {
  color: var(--tag-red-fg);
  font-size: var(--text-sm);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.start {
  margin-block-start: var(--space-3);
}

.start__dates {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
</style>
