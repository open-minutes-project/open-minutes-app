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
/* Ink on pale yellow, 16:1; weight carries the cue in forced-colors mode. */
.match {
  background: var(--tag-yellow-bg);
  color: var(--color-on-highlight);
  font-weight: 700;
}

@media (forced-colors: active) {
  .match {
    background: Mark;
    color: MarkText;
  }
}
</style>
