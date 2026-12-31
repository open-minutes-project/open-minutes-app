<script setup lang="ts">
/**
 * Saves the meeting, or removes it. A form, so it works without JavaScript;
 * with it, the page stays where it is. Signed out, it leads to signing in.
 */
const props = defineProps<{
  meetingId: string;
  /** The meeting's page, to come back to. */
  path: string;
}>();

const { viewer, can } = useViewer();
const { saved, change } = useSaved(props.meetingId);
const added = computed(() => saved.value?.meeting ?? false);
const busy = ref(false);
const problem = ref("");

/** Sends the change without leaving the page. */
async function send(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  const result = await change(!added.value);
  problem.value = result === "done" ? "" : saveProblems[result];
  busy.value = false;
}
</script>

<template>
  <NuxtLink
    v-if="viewer.role === 'public'"
    :to="{ path: '/sign-in', query: { next: path } }"
    class="button button--secondary"
    rel="nofollow"
  >
    <SaveMark />Save meeting
  </NuxtLink>
  <form
    v-else-if="can('saved:manage')"
    action="/saved/change"
    method="post"
    class="save-meeting"
    @submit.prevent="send"
  >
    <input type="hidden" name="meeting" :value="meetingId" />
    <input type="hidden" name="saved" :value="added ? '0' : '1'" />
    <button type="submit" class="button button--secondary">
      <SaveMark :filled="added" />
      <span v-if="added"
        >Saved<span class="visually-hidden">
          meeting (press to remove)</span
        ></span
      >
      <template v-else>Save meeting</template>
    </button>
    <p role="status" class="save-meeting__problem">{{ problem }}</p>
  </form>
</template>

<style scoped>
.save-meeting {
  margin: 0;
}

.save-meeting__problem {
  max-width: 20rem;
  margin: 0.25rem 0 0;
  font-size: var(--text-sm);
}

.save-meeting__problem:empty {
  margin: 0;
}
</style>
