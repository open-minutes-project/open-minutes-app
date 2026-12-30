<script setup lang="ts">
import type { MarkdownSpan } from "~/utils/markdown-blocks";

/** A line of a document, with its links. */
defineProps<{ spans: MarkdownSpan[] }>();
</script>

<template>
  <template v-for="(span, index) in spans" :key="index"
    ><a v-if="span.href" :href="span.href">{{ span.text }}</a
    ><BreakableText v-else :text="span.text"
  /></template>
</template>
