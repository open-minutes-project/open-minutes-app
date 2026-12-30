<script setup lang="ts">
import { apiDocs } from "../../shared/utils/api-docs";

const { siteUrl } = useRuntimeConfig().public;
const blocks = markdownBlocks(apiDocs(siteUrl));

useHead({ title: "Public API documentation" });
const description =
  "How to search and download public meeting records from the Open Minutes Project, as JSON and without an account.";
useSeoMeta({ description, ogDescription: description });
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Home', to: '/' }, { label: 'Public API documentation' }]"
  />
  <PageHeading title="Public API documentation">
    <p>
      For programs that read this site's records. Also available
      <a href="/v1/">as Markdown</a>.
    </p>
  </PageHeading>

  <template v-for="(block, index) in blocks" :key="index">
    <h2 v-if="block.kind === 'heading'">
      <MarkdownSpans :spans="block.spans" />
    </h2>
    <p v-else-if="block.kind === 'paragraph'">
      <MarkdownSpans :spans="block.spans" />
    </p>
    <ul v-else-if="block.kind === 'list'">
      <li v-for="(item, at) in block.items" :key="at">
        <MarkdownSpans :spans="item" />
      </li>
    </ul>
    <pre
      v-else-if="block.kind === 'code'"
      class="api-docs__code"
    ><code>{{ block.text }}</code></pre>
  </template>
</template>

<style scoped>
.api-docs__code {
  max-width: var(--measure);
  margin: 0 0 var(--space-2);
  padding: var(--space-2);
  background: var(--color-paper-muted);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
