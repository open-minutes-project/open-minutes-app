<script setup lang="ts">
/** One rule as the form edits it: "" stands for "skip". */
export interface TitleRuleRow {
  titleIncludes: string;
  bodyId: string;
}

defineProps<{
  /** Bodies to route to, grouped by jurisdiction. */
  bodyGroups: {
    id: string;
    name: string;
    bodies: { id: string; name: string }[];
  }[];
}>();

const rules = defineModel<TitleRuleRow[]>({ required: true });
const id = useId();
</script>

<template>
  <fieldset class="title-rules">
    <legend>Title rules</legend>
    <p class="hint">
      For platforms that file one body's meetings under another: a meeting whose
      title contains the text goes to the body chosen, or is skipped, whatever
      body the plugin gave. The first matching rule wins.
    </p>
    <div
      v-for="(rule, index) in rules"
      :key="index"
      class="field-row"
      role="group"
      :aria-label="`Title rule ${index + 1}`"
    >
      <div class="field">
        <label :for="`${id}-text-${index}`">Title contains</label>
        <input
          :id="`${id}-text-${index}`"
          v-model="rule.titleIncludes"
          type="text"
          required
        />
      </div>
      <div class="field">
        <label :for="`${id}-body-${index}`">Then</label>
        <select :id="`${id}-body-${index}`" v-model="rule.bodyId">
          <option value="">Skip the meeting</option>
          <optgroup v-for="j in bodyGroups" :key="j.id" :label="j.name">
            <option v-for="b in j.bodies" :key="b.id" :value="b.id">
              Route to {{ b.name }}
            </option>
          </optgroup>
        </select>
      </div>
      <button
        type="button"
        class="button button--secondary"
        @click="rules.splice(index, 1)"
      >
        Remove<span class="visually-hidden"> title rule {{ index + 1 }}</span>
      </button>
    </div>
    <button
      type="button"
      class="button button--secondary"
      @click="rules.push({ titleIncludes: '', bodyId: '' })"
    >
      Add a title rule
    </button>
  </fieldset>
</template>

<style scoped>
.title-rules {
  margin: 0 0 var(--space-3);
  padding: var(--space-2) var(--space-3) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-paper);
}

.title-rules legend {
  padding-inline: var(--space-1);
  font-weight: var(--weight-strong);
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
.field select {
  width: 100%;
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
</style>
