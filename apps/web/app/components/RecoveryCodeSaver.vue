<script setup lang="ts">
/**
 * Shows a new recovery code, once, and has the person retype its end to show
 * they saved it.
 */
const props = defineProps<{
  code: string;
  /** Offers to go on without saving it, for someone with a passkey. */
  skippable?: boolean;
  pending?: boolean;
  /** What went wrong after they confirmed. */
  failure?: string;
}>();
const emit = defineEmits<{ confirmed: []; skipped: [] }>();

const heading = useTemplateRef<HTMLElement>("heading");
const typed = ref("");
const mismatch = ref(false);
const copied = ref("");

onMounted(() => heading.value?.focus());

/** Puts the code on the clipboard. */
async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.code);
    copied.value = "Copied.";
  } catch {
    copied.value = "Couldn't copy it. Select the code and copy it yourself.";
  }
}

/** Saves the code as a text file. */
function download(): void {
  const text = recoveryCodeFile(props.code, globalThis.location.origin);
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "open-minutes-recovery-code.txt";
  link.click();
  URL.revokeObjectURL(url);
}

/** Checks the retyped group. */
function confirm(): void {
  mismatch.value = !endsCode(props.code, typed.value);
  if (!mismatch.value) emit("confirmed");
}

const error = computed(() =>
  mismatch.value
    ? "That doesn't match the end of the code. Check what you saved."
    : props.failure || undefined,
);
</script>

<template>
  <section class="saver">
    <h2 ref="heading" tabindex="-1">Save your recovery code</h2>
    <p>
      This code signs you in if you lose your passkey or can't use one. It works
      as many times as you need. Keep it somewhere private, such as a password
      manager, because anyone who has it can sign in as you.
    </p>
    <p><strong>We show it only once.</strong></p>
    <p class="saver__code">
      <code data-testid="recovery-code">
        <template v-for="(group, i) in code.split('-')" :key="i"
          ><span v-if="i">-</span><wbr v-if="i" /><span>{{
            group
          }}</span></template
        >
      </code>
    </p>
    <div class="saver__actions">
      <button type="button" class="button button--secondary" @click="copy">
        Copy
      </button>
      <button type="button" class="button button--secondary" @click="download">
        Download
      </button>
      <span role="status">{{ copied }}</span>
    </div>
    <form class="card card--form" @submit.prevent="confirm">
      <FormField
        label="Last five characters of your code"
        hint="Type them from where you saved the code."
        :error="error"
      >
        <template #default="field">
          <input
            :id="field.id"
            v-model="typed"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            required
            :aria-invalid="field.invalid"
            :aria-describedby="field.describedby"
          />
        </template>
      </FormField>
      <div class="saver__actions">
        <button type="submit" class="button" :disabled="pending">
          I saved my code
        </button>
        <button
          v-if="skippable"
          type="button"
          class="button button--secondary"
          @click="emit('skipped')"
        >
          Skip for now
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.saver h2:focus {
  outline: none;
}

.saver__code {
  max-width: 40rem;
  padding: var(--space-2) var(--space-3);
  border: var(--border-strong);
  border-radius: var(--radius);
  background: var(--color-paper);
  font-size: var(--text-lg, 1.25rem);
}

.saver__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
  margin-bottom: var(--space-3);
}

.card .saver__actions {
  margin-bottom: 0;
}
</style>
