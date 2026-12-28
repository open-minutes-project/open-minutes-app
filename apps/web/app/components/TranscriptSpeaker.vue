<script setup lang="ts">
/** Who a numbered speaker is: an official or staff, or a public commenter. */
export interface SpeakerName {
  speaker: number;
  status: "confirmed" | "likely" | "commenter";
  name: string;
  role: string | null;
  /** Their page, when they have one. */
  path: string | null;
}

/** A speaker's name and title above their words, or only their number. */
defineProps<{
  /** The label from the transcript, such as "Speaker 3". */
  label: string;
  person?: SpeakerName | undefined;
}>();
</script>

<template>
  <template v-if="!person">{{ label }}</template>
  <template v-else>
    <NuxtLink
      v-if="person.path"
      :to="person.path"
      class="transcript-speaker__name"
      >{{ person.name }}</NuxtLink
    >
    <template v-else>{{ person.name }}</template>
    <span v-if="person.role" class="transcript-speaker__about"
      >{{ " " }}{{ person.role }}</span
    >
    <span v-if="person.status === 'likely'" class="transcript-speaker__about"
      >{{ " " }}(likely)</span
    >
  </template>
</template>

<style scoped>
.transcript-speaker__name,
.transcript-speaker__name:visited {
  color: inherit;
  text-decoration-color: var(--color-border);
}

.transcript-speaker__about {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  font-weight: normal;
}
</style>
