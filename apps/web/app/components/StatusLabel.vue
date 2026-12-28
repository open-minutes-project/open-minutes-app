<script setup lang="ts">
import type { StatusLook } from "~/utils/status-looks";

/**
 * A status in words. Usual states are plain or muted text; a tone makes it a
 * tag, for the exceptions.
 */
defineProps<{ look: StatusLook }>();
</script>

<template>
  <span v-if="look === 'plain' || look === 'muted'" :class="`status--${look}`"
    ><slot
  /></span>
  <AppTag v-else :tone="look"><slot /></AppTag>
</template>

<style scoped>
.status--muted {
  color: var(--color-ink-muted);
}
</style>
