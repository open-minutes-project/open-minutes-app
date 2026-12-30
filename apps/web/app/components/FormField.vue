<script setup lang="ts">
/**
 * One labelled form control with an optional hint and error, wired for
 * screen readers (GOV.UK pattern). The control goes in the default slot and
 * receives `id`, `describedby` and `invalid` to bind.
 */
const props = defineProps<{
  label: string;
  hint?: string | undefined;
  /** Shown under the hint, and marks the control invalid. */
  error?: string | undefined;
  /** Says the field may be left empty. */
  optional?: boolean;
}>();

const id = useId();
const describedby = computed(
  () =>
    [props.hint ? `${id}-hint` : "", props.error ? `${id}-error` : ""]
      .filter(Boolean)
      .join(" ") || undefined,
);
const invalid = computed(() => (props.error ? ("true" as const) : undefined));
</script>

<template>
  <div class="form-field" :class="{ 'form-field--error': props.error }">
    <label :for="id"
      >{{ props.label
      }}<span v-if="props.optional" class="form-field__optional">
        (optional)</span
      ></label
    >
    <p v-if="props.hint" :id="`${id}-hint`" class="form-field__hint">
      {{ props.hint }}
    </p>
    <p v-if="props.error" :id="`${id}-error`" class="form-field__error">
      <span class="visually-hidden">Error:</span> {{ props.error }}
    </p>
    <slot :id="id" :describedby="describedby" :invalid="invalid" />
  </div>
</template>

<style scoped>
.form-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.375rem;
  max-width: 40rem;
  margin-bottom: var(--space-3);
}

.form-field--error {
  padding-left: var(--space-2);
  border-left: 3px solid var(--tag-red-fg);
}

label {
  font-size: var(--text-sm);
  font-weight: var(--weight-strong);
}

.form-field__optional {
  font-weight: 400;
}

.form-field__hint,
.form-field__error {
  margin: 0;
  font-size: var(--text-sm);
}

.form-field__hint {
  color: var(--color-ink-muted);
}

.form-field__error {
  color: var(--tag-red-fg);
  font-weight: var(--weight-strong);
}

.form-field :slotted(textarea) {
  min-height: 6rem;
}
</style>
