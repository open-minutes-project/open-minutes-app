<script setup lang="ts">
/**
 * What the visitor can do to improve a page, by their role (ADR 0012):
 * everyone sees "Report a problem" (signing in first if needed); contributors
 * see "Suggest a change"; admins see "Edit", which applies at once.
 */
const props = defineProps<{
  /** The meeting or body TypeID. */
  about: string;
  /** Whether the page is a meeting, which has details to change. */
  meeting?: boolean;
}>();

const { can } = useViewer();
const headingId = useId();
const about = computed(() => encodeURIComponent(props.about));
</script>

<template>
  <nav class="contribute" :aria-labelledby="headingId">
    <h2 :id="headingId" class="contribute__heading">Improve this page</h2>
    <ul>
      <li v-if="props.meeting && can('propose')">
        <NuxtLink :to="`/meetings/${props.about}/suggest`">{{
          can("edit") ? "Edit meeting details" : "Suggest a change"
        }}</NuxtLink>
      </li>
      <li v-if="can('propose')">
        <NuxtLink :to="`/press/suggest?about=${about}`">{{
          can("edit") ? "Add a news article" : "Suggest a news article"
        }}</NuxtLink>
      </li>
      <li>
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
