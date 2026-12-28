<script setup lang="ts">
/**
 * What a suggestion to add something holds, for the review page: a missing
 * record's link, a recording channel, speakers' names, or a public body or place
 * to set up.
 */
const props = defineProps<{
  kind: string;
  changes: Record<string, unknown>;
}>();

/** A speaker's name in a suggestion. */
interface Choice {
  kind: "named" | "commenter" | "unnamed";
  name?: string;
  role?: string | null;
}

const speakers = computed(() =>
  Object.entries((props.changes.speakers ?? {}) as Record<string, Choice>).map(
    ([number, c]) => ({
      number,
      who:
        c.kind === "named"
          ? [c.name, c.role].filter(Boolean).join(", ")
          : c.kind === "commenter"
            ? "A public commenter (not named)"
            : "Not known: show only the number",
    }),
  ),
);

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
    <template v-else-if="props.kind === 'speakers'">
      <template v-for="s in speakers" :key="s.number">
        <dt>Speaker {{ s.number }}</dt>
        <dd>{{ s.who }}</dd>
      </template>
      <dt>Check</dt>
      <dd>
        <NuxtLink :to="`/speakers/suggest?transcript=${text('artifactId')}`"
          >What each speaker said</NuxtLink
        >
      </dd>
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
