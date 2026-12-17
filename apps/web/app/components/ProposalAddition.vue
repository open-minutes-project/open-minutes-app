<script setup lang="ts">
/**
 * What a suggestion to add something holds, for the review page: a missing
 * record's link, a recording channel, or a public body or place to set up.
 */
const props = defineProps<{
  kind: string;
  changes: Record<string, unknown>;
}>();

const text = (key: string): string => String(props.changes[key] ?? "");
</script>

<template>
  <dl class="addition">
    <template v-if="props.kind === 'record'">
      <dt>Record</dt>
      <dd>{{ artifactTypeLabels[text("type")] ?? text("type") }}</dd>
      <dt>Link</dt>
      <dd>
        <a :href="text('url')" rel="external noopener nofollow">{{
          text("url")
        }}</a>
      </dd>
    </template>
    <template v-else-if="props.kind === 'channel'">
      <dt>YouTube channel</dt>
      <dd>
        <a
          :href="`https://www.youtube.com/channel/${text('channelId')}`"
          rel="external noopener nofollow"
          >{{ text("channelId") }}</a
        >
      </dd>
      <dt>Words in every title</dt>
      <dd>{{ text("titleIncludes") || "(any title)" }}</dd>
    </template>
    <template v-else>
      <dt>Name</dt>
      <dd>{{ text("name") }}</dd>
      <dt>Website</dt>
      <dd>
        <a :href="text('website')" rel="external noopener nofollow">{{
          text("website")
        }}</a>
      </dd>
      <dt>Next step</dt>
      <dd>
        Approving records the decision. Set it up at
        <NuxtLink to="/admin/jurisdictions/new">Add a place</NuxtLink>.
      </dd>
    </template>
  </dl>
</template>

<style scoped>
.addition {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: var(--space-1) var(--space-3);
}

.addition dt {
  font-weight: var(--weight-strong);
}

.addition dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
