<script setup lang="ts">
/** The fields an admin edits on a source. */
export interface SourceFormValue {
  pluginId: string;
  name: string;
  /** Settings as JSON text. */
  config: string;
  enabled: boolean;
  lookbackDays: number;
  lookaheadDays: number;
  alertAfterRuns: number;
  expectsMeetings: boolean;
  bodies: { scheme: string; value: string; bodyId: string }[];
  /** Title rules; bodyId "" skips the meeting. */
  titleRules: { titleIncludes: string; bodyId: string }[];
}

const props = defineProps<{
  /** The source to edit; omit to add one. */
  sourceId?: string;
  editVersion?: number;
  initial?: SourceFormValue;
  /**
   * Which fields to show on a source's tabbed page: its settings, or its
   * bodies and title rules. Omit to show every field. Saving always sends
   * every field, so the hidden ones keep their values.
   */
  section?: "settings" | "mappings";
}>();

const showSettings = computed(() => props.section !== "mappings");
const showMappings = computed(() => props.section !== "settings");

const emit = defineEmits<{ saved: [id: string] }>();

const { data: plugins } = await useFetch("/api/admin/plugins", {
  default: () => [],
});
const { data: bodyGroups } = await useFetch("/api/search/bodies", {
  default: () => [],
});

const form = reactive<SourceFormValue>(
  structuredClone(
    toRaw(props.initial) ?? {
      pluginId: "",
      name: "",
      config: "{}",
      enabled: false,
      lookbackDays: 30,
      lookaheadDays: 60,
      alertAfterRuns: 3,
      expectsMeetings: true,
      bodies: [],
      titleRules: [],
    },
  ),
);

const revision = ref(props.editVersion ?? 0);
const issues = ref<string[]>([]);
const saved = ref(false);
const pending = ref(false);
const id = useId();

const schema = computed(() => {
  const plugin = plugins.value.find((p) => p.id === form.pluginId);
  return plugin?.configJsonSchema
    ? JSON.stringify(plugin.configJsonSchema, null, 2)
    : null;
});

/** Adds an empty body mapping row. */
function addBody(): void {
  form.bodies.push({ scheme: "", value: "", bodyId: "" });
}

/**
 * Removes one body mapping row.
 * @param index The row.
 */
function removeBody(index: number): void {
  form.bodies.splice(index, 1);
}

/** Saves the source; on problems, lists them for the admin to fix. */
async function submit(): Promise<void> {
  pending.value = true;
  issues.value = [];
  saved.value = false;
  try {
    const result = await $fetch<{ id: string }>(
      props.sourceId
        ? `/api/admin/sources/${props.sourceId}`
        : "/api/admin/sources",
      {
        method: props.sourceId ? "PUT" : "POST",
        body: form,
        headers: {
          "x-source-section": props.section ?? "all",
          "if-match": `"${revision.value}"`,
        },
      },
    );
    revision.value += 1;
    saved.value = true;
    emit("saved", result.id);
  } catch (caught) {
    const body = (caught as { data?: { data?: { issues?: string[] } } }).data;
    issues.value = body?.data?.issues ?? ["The source couldn't be saved."];
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <form class="source-form" @submit.prevent="submit">
    <div v-if="issues.length" role="alert" class="source-form__problems">
      <h2>Fix these before saving</h2>
      <ul>
        <li v-for="issue in issues" :key="issue">{{ issue }}</li>
      </ul>
    </div>
    <p v-if="saved" role="status" class="source-form__saved">Saved.</p>

    <template v-if="showSettings">
      <div class="field">
        <label :for="`${id}-name`">Name</label>
        <input :id="`${id}-name`" v-model="form.name" type="text" required />
      </div>
      <div class="field">
        <label :for="`${id}-plugin`">Plugin</label>
        <select :id="`${id}-plugin`" v-model="form.pluginId" required>
          <option value="" disabled>Choose a plugin</option>
          <option v-for="p in plugins" :key="p.id" :value="p.id">
            {{ p.id }} ({{ p.version }})
          </option>
        </select>
      </div>
      <div class="field field--check">
        <input :id="`${id}-enabled`" v-model="form.enabled" type="checkbox" />
        <label :for="`${id}-enabled`">Enable imports and run on schedule</label>
      </div>
      <div class="field-row">
        <div class="field">
          <label :for="`${id}-lookback`">Days back</label>
          <input
            :id="`${id}-lookback`"
            v-model.number="form.lookbackDays"
            type="number"
            min="0"
            required
          />
        </div>
        <div class="field">
          <label :for="`${id}-lookahead`">Days ahead</label>
          <input
            :id="`${id}-lookahead`"
            v-model.number="form.lookaheadDays"
            type="number"
            min="0"
            required
          />
        </div>
      </div>
      <div class="field">
        <label :for="`${id}-alert-after`">Alert after failed runs</label>
        <p :id="`${id}-alert-after-hint`" class="hint">
          Email the admins when this many runs in a row fail or list nothing.
        </p>
        <input
          :id="`${id}-alert-after`"
          v-model.number="form.alertAfterRuns"
          :aria-describedby="`${id}-alert-after-hint`"
          type="number"
          min="1"
          max="100"
          required
        />
      </div>
      <div class="field field--check">
        <input
          :id="`${id}-expects`"
          v-model="form.expectsMeetings"
          type="checkbox"
        />
        <label :for="`${id}-expects`">
          A run that lists no meetings is a problem
        </label>
      </div>
      <div class="field">
        <label :for="`${id}-config`">Settings</label>
        <p :id="`${id}-config-hint`" class="hint">
          A JSON object, checked against the plugin's settings schema on save.
        </p>
        <textarea
          :id="`${id}-config`"
          v-model="form.config"
          :aria-describedby="`${id}-config-hint`"
          rows="10"
          spellcheck="false"
        />
        <details v-if="schema">
          <summary>Settings this plugin accepts</summary>
          <pre>{{ schema }}</pre>
        </details>
      </div>
    </template>

    <template v-if="showMappings">
      <fieldset class="source-form__bodies">
        <legend>Bodies</legend>
        <p class="hint">
          Map each body identifier the plugin emits (scheme and value) to a body
          here. Meetings naming no mapped body are skipped.
        </p>
        <div
          v-for="(body, index) in form.bodies"
          :key="index"
          class="field-row"
          role="group"
          :aria-label="`Body ${index + 1}`"
        >
          <div class="field">
            <label :for="`${id}-scheme-${index}`">Scheme</label>
            <input
              :id="`${id}-scheme-${index}`"
              v-model="body.scheme"
              type="text"
              required
            />
          </div>
          <div class="field">
            <label :for="`${id}-value-${index}`">Value</label>
            <input
              :id="`${id}-value-${index}`"
              v-model="body.value"
              type="text"
              required
            />
          </div>
          <div class="field">
            <label :for="`${id}-body-${index}`">Body</label>
            <select :id="`${id}-body-${index}`" v-model="body.bodyId" required>
              <option value="" disabled>Choose a body</option>
              <optgroup v-for="j in bodyGroups" :key="j.id" :label="j.name">
                <option v-for="b in j.bodies" :key="b.id" :value="b.id">
                  {{ b.name }}
                </option>
              </optgroup>
            </select>
          </div>
          <button
            type="button"
            class="button button--secondary"
            @click="removeBody(index)"
          >
            Remove<span class="visually-hidden"> body {{ index + 1 }}</span>
          </button>
        </div>
        <button type="button" class="button button--secondary" @click="addBody">
          Add a body
        </button>
      </fieldset>

      <TitleRulesFieldset v-model="form.titleRules" :body-groups="bodyGroups" />
    </template>

    <button type="submit" class="button" :disabled="pending">
      {{ sourceId ? "Save changes" : "Add source" }}
    </button>
  </form>
</template>

<style scoped>
.source-form {
  max-width: 48rem;
}

.field {
  margin-bottom: var(--space-3);
}

.field label {
  display: block;
  margin-bottom: var(--space-1);
  font-weight: var(--weight-strong);
}

.field input:not([type="checkbox"]),
.field select,
.field textarea {
  width: 100%;
}

.field textarea,
.field pre {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
}

.field--check {
  display: flex;
  gap: var(--space-1);
  align-items: center;
}

.field--check label {
  margin: 0;
}

.field--check input {
  width: 1.5rem;
  height: 1.5rem;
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

.source-form__bodies {
  margin: 0 0 var(--space-3);
  padding: var(--space-2) var(--space-3) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-paper);
}

.source-form__bodies legend {
  padding-inline: var(--space-1);
  font-weight: var(--weight-strong);
}

.source-form__problems,
.source-form__saved {
  margin-bottom: var(--space-3);
  padding: var(--space-1) var(--space-2);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}

.source-form__problems h2 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}

.source-form__saved {
  border-color: var(--tag-green-fg);
  background: var(--tag-green-bg);
  color: var(--tag-green-fg);
}
</style>
