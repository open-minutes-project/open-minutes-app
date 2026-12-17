<script setup lang="ts">
/**
 * Text with search matches marked. Runs are rendered as text, never as HTML,
 * so indexed content can't inject markup.
 */
defineProps<{
  segments: { text: string; match: boolean }[];
}>();
</script>

<template>
  <span
    ><template v-for="(s, index) in segments" :key="index"
      ><mark v-if="s.match" class="match">{{ s.text }}</mark
      ><template v-else>{{ s.text }}</template></template
    ></span
  >
</template>

<style scoped>
/* Dark ink on pale yellow, 11:1; weight carries the cue in forced-colors mode. */
.match {
  border-radius: 2px;
  background: var(--color-highlight-tint);
  color: var(--color-on-highlight-tint);
  font-weight: var(--weight-strong);
}

@media (forced-colors: active) {
  .match {
    background: Mark;
    color: MarkText;
  }
}
</style>
