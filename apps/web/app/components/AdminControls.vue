<script setup lang="ts">
/**
 * Admin-only actions for a canonical meeting, body or place page. Actions
 * live here once so they don't also appear under "Improve this page".
 */
const props = defineProps<{
  /** The meeting, body or jurisdiction TypeID. */
  about: string;
  /** Which kind of record the page shows. */
  kind: "meeting" | "body" | "place";
}>();

const { can } = useViewer();
const headingId = useId();
const about = computed(() => encodeURIComponent(props.about));

const editPath = computed(() => {
  if (props.kind === "meeting") return `/admin/meetings/${props.about}/edit`;
  if (props.kind === "body") return `/admin/bodies/${props.about}/edit`;
  return `/admin/jurisdictions/${props.about}/edit`;
});

const editLabel = computed(() => {
  if (props.kind === "meeting") return "Edit meeting details";
  if (props.kind === "body") return "Edit body details";
  return "Edit place details";
});
</script>

<template>
  <div
    v-if="can('admin:tools')"
    class="admin-controls"
    data-testid="admin-controls"
  >
    <nav :aria-labelledby="headingId" class="admin-controls__nav">
      <h2 :id="headingId" class="admin-controls__heading">Admin</h2>
      <ul>
        <li>
          <NuxtLink :to="editPath">{{ editLabel }}</NuxtLink>
        </li>
        <li v-if="props.kind === 'meeting'">
          <NuxtLink :to="`/records/suggest?about=${about}`"
            >Add a missing record</NuxtLink
          >
        </li>
        <li v-if="props.kind === 'body'">
          <NuxtLink :to="`/recordings/suggest?about=${about}`"
            >Add a recording channel</NuxtLink
          >
        </li>
        <li v-if="props.kind !== 'place'">
          <NuxtLink :to="`/press/suggest?about=${about}`"
            >Add a news article</NuxtLink
          >
        </li>
      </ul>
    </nav>
    <div v-if="$slots.default" class="admin-controls__tools">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.admin-controls {
  margin-block: var(--space-4);
  padding-top: var(--space-2);
  border-top: var(--border-strong);
}

.admin-controls__heading {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}

.admin-controls__nav ul {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.admin-controls__tools {
  margin-top: var(--space-3);
}
</style>
