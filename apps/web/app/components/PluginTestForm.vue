<script setup lang="ts">
import type { TestRun } from "@pma/plugins";

const props = defineProps<{ pluginId: string; versionId: string }>();
const emit = defineEmits<{ tested: [] }>();

/**
 * A date some days from today, as YYYY-MM-DD.
 * @param days Days from today; negative for the past.
 * @returns The date.
 */
function dayFromToday(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

const id = useId();
const config = ref("{}");
const from = ref(dayFromToday(-30));
const to = ref(dayFromToday(30));
const issues = ref<string[]>([]);
const pending = ref(false);
const run = ref<TestRun | null>(null);

const steps = computed(() =>
  run.value
    ? [
        { name: "List meetings", result: run.value.listing },
        { name: "Read the first meeting", result: run.value.meeting },
      ]
    : [],
);

/**
 * Formats a step's value for reading.
 * @param value What the plugin returned.
 * @returns Indented JSON, cut short past 20,000 characters.
 */
function pretty(value: unknown): string {
  const text = JSON.stringify(value, null, 2) ?? "";
  return text.length > 20_000 ? `${text.slice(0, 20_000)}\n…` : text;
}

/** Runs the version in a sandbox and shows what each step returned. */
async function submit(): Promise<void> {
  pending.value = true;
  issues.value = [];
  run.value = null;
  try {
    run.value = await $fetch<TestRun>(
      `/api/admin/plugins/${props.pluginId}/versions/${props.versionId}/test`,
      {
        method: "POST",
        body: { config: config.value, from: from.value, to: to.value },
      },
    );
    emit("tested");
  } catch (caught) {
    const failure = caught as {
      data?: { statusMessage?: string; data?: { issues?: string[] } };
    };
    issues.value = failure.data?.data?.issues ?? [
      failure.data?.statusMessage ?? "The test couldn't run.",
    ];
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <form class="plugin-test" @submit.prevent="submit">
    <div v-if="issues.length" role="alert" class="plugin-test__problems">
      <h3>The test didn't run</h3>
      <ul>
        <li v-for="issue in issues" :key="issue">{{ issue }}</li>
      </ul>
    </div>
    <div class="field">
      <label :for="`${id}-config`">Test settings</label>
      <p :id="`${id}-config-hint`" class="hint">
        JSON, as a source using this plugin would hold it.
      </p>
      <textarea
        :id="`${id}-config`"
        v-model="config"
        :aria-describedby="`${id}-config-hint`"
        rows="6"
        spellcheck="false"
      />
    </div>
    <div class="field-row">
      <div class="field">
        <label :for="`${id}-from`">From</label>
        <input :id="`${id}-from`" v-model="from" type="date" required />
      </div>
      <div class="field">
        <label :for="`${id}-to`">To</label>
        <input :id="`${id}-to`" v-model="to" type="date" required />
      </div>
      <button type="submit" class="button" :disabled="pending">
        {{ pending ? "Running…" : "Run test" }}
      </button>
    </div>
  </form>

  <div v-if="run" role="status" aria-live="polite">
    <section v-for="step in steps" :key="step.name" class="plugin-test__step">
      <h3>
        {{ step.name }}:
        <AppTag v-if="!step.result">Skipped</AppTag>
        <AppTag v-else-if="step.result.ok" tone="green">Worked</AppTag>
        <AppTag v-else tone="red">Failed</AppTag>
      </h3>
      <template v-if="step.result">
        <p v-if="!step.result.ok">{{ step.result.error }}</p>
        <ul v-if="!step.result.ok && step.result.issues">
          <li v-for="issue in step.result.issues" :key="issue">{{ issue }}</li>
        </ul>
        <details v-if="step.result.log.length">
          <summary>Log ({{ step.result.log.length }} lines)</summary>
          <pre>{{
            step.result.log.map((l) => `${l.level}: ${l.message}`).join("\n")
          }}</pre>
        </details>
        <details v-if="step.result.ok">
          <summary>What it returned</summary>
          <pre>{{ pretty(step.result.value) }}</pre>
        </details>
      </template>
    </section>
  </div>
</template>

<style scoped>
.field {
  margin-bottom: var(--space-3);
}

.field label {
  display: block;
  margin-bottom: var(--space-1);
  font-weight: var(--weight-strong);
}

.field input,
.field textarea {
  width: 100%;
}

.field textarea,
pre {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
}

pre {
  max-height: 30rem;
  overflow: auto;
}

.field-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: end;
}

.field-row .field {
  flex: 1 1 10rem;
}

.field-row > .button {
  margin-bottom: var(--space-3);
}

.hint {
  margin-bottom: var(--space-1);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.plugin-test__step h3 {
  font-size: var(--text-base);
}

.plugin-test__problems {
  margin-bottom: var(--space-3);
  padding: var(--space-1) var(--space-2);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}

.plugin-test__problems h3 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}
</style>
