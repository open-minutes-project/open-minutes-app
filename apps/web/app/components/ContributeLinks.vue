<script setup lang="ts">
/**
 * What the visitor can do to improve a page, by their role (ADR 0012):
 * contributors see "Suggest a change" and everyone sees "Report a problem"
 * where the page supports it. An admin's direct edit and add actions live in
 * `AdminControls`, so they appear once.
 */
const props = defineProps<{
  /** The meeting, body or place TypeID. */
  about: string;
  /** What the page shows, which decides what can be added to it. */
  kind: "meeting" | "body" | "place";
}>();

const { can } = useViewer();
const headingId = useId();
const about = computed(() => encodeURIComponent(props.about));
const isAdmin = computed(() => can("admin:tools"));
</script>

<template>
  <nav
    v-if="props.kind !== 'place' || can('propose')"
    class="contribute"
    :aria-labelledby="headingId"
  >
    <h2 :id="headingId" class="contribute__heading">Improve this page</h2>
    <ul>
      <li v-if="props.kind === 'meeting' && can('propose') && !isAdmin">
        <NuxtLink :to="`/meetings/${props.about}/suggest`"
          >Suggest a change</NuxtLink
        >
      </li>
      <li v-if="props.kind === 'meeting' && can('propose') && !isAdmin">
        <NuxtLink :to="`/records/suggest?about=${about}`"
          >Suggest a missing record</NuxtLink
        >
      </li>
      <li v-if="props.kind === 'body' && can('propose') && !isAdmin">
        <NuxtLink :to="`/recordings/suggest?about=${about}`"
          >Suggest a recording channel</NuxtLink
        >
      </li>
      <li v-if="props.kind === 'place' && can('propose')">
        <NuxtLink :to="`/places/suggest?about=${about}`"
          >Suggest a public body</NuxtLink
        >
      </li>
      <li v-if="props.kind !== 'place' && can('propose') && !isAdmin">
        <NuxtLink :to="`/press/suggest?about=${about}`"
          >Suggest a news article</NuxtLink
        >
      </li>
      <li v-if="props.kind !== 'place'">
        <NuxtLink :to="`/report?about=${about}`">Report a problem</NuxtLink>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.contribute {
  margin-block: var(--space-4);
  padding-top: var(--space-2);
  border-top: var(--border-strong);
}

.contribute__heading {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}

.contribute ul {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
