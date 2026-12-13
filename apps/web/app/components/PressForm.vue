<script setup lang="ts">
/** The fields an admin edits on a press item. */
export interface PressFormValue {
  url: string;
  headline: string;
  outlet: string;
  author: string;
  /** `YYYY-MM-DD`. */
  publishedOn: string;
  archiveUrl: string;
  /** Pasted page links or IDs of what the article covers. */
  links: string[];
}

const props = defineProps<{
  /** The press item to edit; omit to add one. */
  pressId?: string;
  initial?: PressFormValue;
}>();

const emit = defineEmits<{ saved: [id: string] }>();

const form = reactive<PressFormValue>(
  structuredClone(
    toRaw(props.initial) ?? {
      url: "",
      headline: "",
      outlet: "",
      author: "",
      publishedOn: "",
      archiveUrl: "",
      links: [""],
    },
  ),
);

const issues = ref<string[]>([]);
const pending = ref(false);
const id = useId();

/** Adds an empty link row. */
function addLink(): void {
  form.links.push("");
}

/**
 * Removes one link row.
 * @param index The row.
 */
function removeLink(index: number): void {
  form.links.splice(index, 1);
}

/** Saves the item; on problems, lists them for the admin to fix. */
async function submit(): Promise<void> {
  pending.value = true;
  issues.value = [];
  try {
    const result = await $fetch<{ id: string }>(
      props.pressId ? `/api/admin/press/${props.pressId}` : "/api/admin/press",
      { method: props.pressId ? "PUT" : "POST", body: form },
    );
    emit("saved", result.id);
  } catch (caught) {
    const body = (caught as { data?: { data?: { issues?: string[] } } }).data;
    issues.value = body?.data?.issues ?? ["The press item couldn't be saved."];
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <form class="press-form" @submit.prevent="submit">
    <div v-if="issues.length" role="alert" class="press-form__problems">
      <h2>Fix these before saving</h2>
      <ul>
        <li v-for="issue in issues" :key="issue">{{ issue }}</li>
      </ul>
    </div>

    <div class="field">
      <label :for="`${id}-url`">Article link</label>
      <input
        :id="`${id}-url`"
        v-model="form.url"
        type="url"
        inputmode="url"
        required
      />
    </div>
    <div class="field">
      <label :for="`${id}-headline`">Headline</label>
      <input
        :id="`${id}-headline`"
        v-model="form.headline"
        type="text"
        required
      />
    </div>
    <div class="field-row">
      <div class="field">
        <label :for="`${id}-outlet`">Outlet</label>
        <input
          :id="`${id}-outlet`"
          v-model="form.outlet"
          type="text"
          required
        />
      </div>
      <div class="field">
        <label :for="`${id}-author`">Author (optional)</label>
        <input :id="`${id}-author`" v-model="form.author" type="text" />
      </div>
      <div class="field">
        <label :for="`${id}-published`">Published</label>
        <input
          :id="`${id}-published`"
          v-model="form.publishedOn"
          type="date"
          required
        />
      </div>
    </div>
    <div class="field">
      <label :for="`${id}-archive`">Archived copy (optional)</label>
      <p :id="`${id}-archive-hint`" class="hint">
        Such as an Internet Archive link, for when the article moves or goes
        behind a paywall. Only links are kept here, never the article's text.
      </p>
      <input
        :id="`${id}-archive`"
        v-model="form.archiveUrl"
        type="url"
        inputmode="url"
        :aria-describedby="`${id}-archive-hint`"
      />
    </div>

    <fieldset class="press-form__links">
      <legend>What it covers</legend>
      <p :id="`${id}-links-hint`" class="hint">
        Paste the link to each meeting, body or person page on this site. For
        one agenda item, copy its link from the meeting page (it ends in
        <code>#agenda_item_…</code>).
      </p>
      <div
        v-for="(_, index) in form.links"
        :key="index"
        class="field-row"
        role="group"
        :aria-label="`Link ${index + 1}`"
      >
        <div class="field">
          <label :for="`${id}-link-${index}`">Page link or ID</label>
          <input
            :id="`${id}-link-${index}`"
            v-model="form.links[index]"
            type="text"
            :aria-describedby="`${id}-links-hint`"
            spellcheck="false"
          />
        </div>
        <button
          type="button"
          class="button button--secondary"
          @click="removeLink(index)"
        >
          Remove<span class="visually-hidden"> link {{ index + 1 }}</span>
        </button>
      </div>
      <button type="button" class="button button--secondary" @click="addLink">
        Add a link
      </button>
    </fieldset>

    <button type="submit" class="button" :disabled="pending">
      {{ pressId ? "Save changes" : "Add press item" }}
    </button>
  </form>
</template>

<style scoped>
.press-form {
  max-width: 48rem;
}

.field {
  margin-bottom: var(--space-3);
}

.field label {
  display: block;
  margin-bottom: var(--space-1);
  font-weight: 700;
}

.field input {
  width: 100%;
  min-height: 2.75rem;
  padding: var(--space-1);
  border: 2px solid var(--color-ink);
  background: var(--color-paper);
  color: var(--color-ink);
  font: inherit;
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

.press-form__links {
  margin: 0 0 var(--space-3);
  padding: var(--space-2) var(--space-3) var(--space-3);
  border: 1px solid var(--color-rule);
}

.press-form__links legend {
  padding-inline: var(--space-1);
  font-weight: 700;
}

.press-form__problems {
  margin-bottom: var(--space-3);
  padding: var(--space-1) var(--space-2);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}

.press-form__problems h2 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}
</style>
