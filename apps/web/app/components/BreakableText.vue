<script setup lang="ts">
/**
 * Text whose long web and email addresses wrap at their punctuation on a
 * narrow screen, not partway through a word.
 */
const props = defineProps<{ text: string }>();

const pieces = computed(() => breakablePieces(props.text));
</script>

<template>
  <template v-for="(piece, index) in pieces" :key="index"
    ><wbr v-if="index > 0" />{{ piece }}</template
  >
</template>
