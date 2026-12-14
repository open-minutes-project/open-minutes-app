<script setup lang="ts">
/**
 * Shared shell for an admin edit form: error summary, the fields in the
 * default slot, and a save button.
 */
const props = defineProps<{
  /** Error messages to collect above the form. */
  errors: string[];
  /** Disables the button while saving. */
  busy?: boolean;
  /** Text on the save button. */
  submitLabel?: string;
}>();

const emit = defineEmits<{ submit: [] }>();
const summary = ref<HTMLElement>();

watch(
  () => props.errors,
  async (errors) => {
    if (errors.length === 0) return;
    await nextTick();
    summary.value?.focus();
  },
);
</script>

<template>
  <div
    v-if="props.errors.length"
    ref="summary"
    class="admin-edit-form__errors"
    role="alert"
    tabindex="-1"
  >
    <h2>Fix these to continue</h2>
    <ul>
      <li v-for="message in props.errors" :key="message">{{ message }}</li>
    </ul>
  </div>
  <form class="card" @submit.prevent="emit('submit')">
    <slot />
    <button type="submit" class="button" :disabled="props.busy">
      {{ props.submitLabel ?? "Save changes" }}
    </button>
  </form>
</template>

<style scoped>
.admin-edit-form__errors {
  margin-bottom: var(--space-4);
  padding: var(--space-2) var(--space-3);
  border: var(--border-strong);
  border-left: 0.5rem solid var(--tag-red-fg);
  background: var(--color-paper);
}

.admin-edit-form__errors h2 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-lg);
}
</style>
