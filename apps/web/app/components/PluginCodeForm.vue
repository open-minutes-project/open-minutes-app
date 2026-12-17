<script lang="ts">
/**
 * The template's line declaring the plugin ID.
 * @param pluginId The ID, or "" before the admin types one.
 * @returns The line.
 */
function idLine(pluginId: string): string {
  return `const PLUGIN_ID = "${pluginId || "my-town"}";`;
}
</script>

<script setup lang="ts">
const props = defineProps<{
  /** The plugin the code belongs to; omit to let the admin name a new one. */
  pluginId?: string;
  /** The code to start from. */
  initialCode: string;
  /** The submit button's words. */
  submitLabel?: string;
}>();

const emit = defineEmits<{
  saved: [saved: { pluginId: string; id: string; created: boolean }];
}>();

const id = useId();
const newId = ref("");
const code = ref(props.initialCode);
const note = ref("");
const issues = ref<string[]>([]);
const pending = ref(false);

// A new plugin's template declares its ID in one line: keep it in step with
// the ID field until the admin edits that line themselves.
watch(newId, (value, previous) => {
  code.value = code.value.replace(idLine(previous), idLine(value));
});

/** Saves the code as a draft version; on problems, lists them. */
async function submit(): Promise<void> {
  pending.value = true;
  issues.value = [];
  const pluginId = props.pluginId ?? newId.value;
  try {
    const saved = await $fetch<{ id: string; created: boolean }>(
      `/api/admin/plugins/${encodeURIComponent(pluginId)}/versions`,
      { method: "POST", body: { code: code.value, note: note.value } },
    );
    emit("saved", { pluginId, ...saved });
  } catch (caught) {
    const failure = caught as {
      data?: { statusMessage?: string; data?: { issues?: string[] } };
    };
    issues.value = failure.data?.data?.issues ?? [
      failure.data?.statusMessage ?? "The code couldn't be saved.",
    ];
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <form class="plugin-code" @submit.prevent="submit">
    <div v-if="issues.length" role="alert" class="plugin-code__problems">
      <h2>Fix these before saving</h2>
      <ul>
        <li v-for="issue in issues" :key="issue">{{ issue }}</li>
      </ul>
    </div>
    <div v-if="!pluginId" class="field">
      <label :for="`${id}-plugin-id`">Plugin ID</label>
      <p :id="`${id}-plugin-id-hint`" class="hint">
        Lowercase words joined by hyphens, such as springfield-city. The code
        must declare the same ID.
      </p>
      <input
        :id="`${id}-plugin-id`"
        v-model="newId"
        :aria-describedby="`${id}-plugin-id-hint`"
        type="text"
        pattern="[a-z0-9]+(-[a-z0-9]+)*"
        required
      />
    </div>
    <div class="field">
      <label :for="`${id}-code`">Code</label>
      <p :id="`${id}-code-hint`" class="hint">
        One JavaScript module whose default export is the plugin. It may import
        only "@pma/source-sdk", and reaches the web only through the site's
        polite fetch.
      </p>
      <textarea
        :id="`${id}-code`"
        v-model="code"
        :aria-describedby="`${id}-code-hint`"
        rows="28"
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
        required
      />
    </div>
    <div class="field">
      <label :for="`${id}-note`">Note (optional)</label>
      <input :id="`${id}-note`" v-model="note" type="text" maxlength="500" />
    </div>
    <button type="submit" class="button" :disabled="pending">
      {{ submitLabel ?? "Save draft" }}
    </button>
  </form>
</template>

<style scoped>
.plugin-code {
  margin-bottom: var(--space-4);
}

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

.field textarea {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  tab-size: 2;
}

.hint {
  margin-bottom: var(--space-1);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.plugin-code__problems {
  margin-bottom: var(--space-3);
  padding: var(--space-1) var(--space-2);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}

.plugin-code__problems h2 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}
</style>
