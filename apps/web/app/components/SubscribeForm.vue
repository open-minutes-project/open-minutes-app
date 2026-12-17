<script setup lang="ts">
/**
 * Sign-up for a body's email updates. A plain form post, so it
 * works without JavaScript.
 */
const props = defineProps<{
  bodyId: string;
  bodyName: string;
  /** Shows the "enter a valid address" error. */
  invalid?: boolean;
}>();

const id = useId();
</script>

<template>
  <form class="subscribe-form" action="/subscriptions" method="post">
    <input type="hidden" name="body" :value="props.bodyId" />
    <label :for="`${id}-email`">Email address</label>
    <p :id="`${id}-hint`" class="hint">
      We'll email you when {{ props.bodyName }} schedules a meeting or posts an
      agenda, agenda packet or minutes. You'll confirm first, and every email
      has an unsubscribe link. We never show or share your address.
    </p>
    <p v-if="props.invalid" :id="`${id}-error`" class="error">
      Enter an email address, such as name@example.com.
    </p>
    <div class="row">
      <input
        :id="`${id}-email`"
        name="email"
        type="email"
        autocomplete="email"
        required
        :aria-invalid="props.invalid ? 'true' : undefined"
        :aria-describedby="
          props.invalid ? `${id}-hint ${id}-error` : `${id}-hint`
        "
      />
      <button type="submit" class="button">Get email updates</button>
    </div>
  </form>
</template>

<style scoped>
.subscribe-form {
  display: grid;
  gap: var(--space-1);
  max-width: 40rem;
  padding: var(--space-3);
  border: var(--border-strong);
  border-radius: var(--radius);
  background: var(--color-paper);
  box-shadow: var(--shadow-card);
}

.subscribe-form label {
  font-weight: var(--weight-strong);
}

.hint {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.error {
  margin: 0;
  color: var(--tag-red-fg);
  font-weight: var(--weight-strong);
}

.row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.row input {
  flex: 1 1 16rem;
}
</style>
