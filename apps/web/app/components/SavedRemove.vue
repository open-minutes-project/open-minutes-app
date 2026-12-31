<script setup lang="ts">
/** Removes something from the saved list. A plain form, without JavaScript. */
defineProps<{
  meetingId: string;
  /** The moment to remove, or else the meeting itself. */
  moment?: { artifactId: string; start: number };
  /** Removes the meeting and every moment in it, once it no longer exists. */
  everything?: boolean;
  /** The page of the list to come back to. */
  page: number;
  /** What it is, read out after "Remove". */
  about: string;
}>();
</script>

<template>
  <form action="/saved/change" method="post" class="saved-remove">
    <input type="hidden" name="meeting" :value="meetingId" />
    <template v-if="moment">
      <input type="hidden" name="transcript" :value="moment.artifactId" />
      <input type="hidden" name="start" :value="moment.start" />
    </template>
    <input type="hidden" name="saved" :value="everything ? 'none' : '0'" />
    <input type="hidden" name="from" :value="page" />
    <button type="submit" class="button button--secondary">
      <span>Remove<span class="visually-hidden">{{ ` ${about}` }}</span></span>
    </button>
  </form>
</template>

<style scoped>
.saved-remove {
  flex: none;
  margin: 0;
}
</style>
