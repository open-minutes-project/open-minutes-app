<script setup lang="ts">
/** Who a numbered speaker is: an official or staff, or a public commenter. */
export interface SpeakerName {
  speaker: number;
  status: "confirmed" | "matched" | "likely" | "commenter";
  name: string;
  role: string | null;
  /** Their page, when they have one. */
  path: string | null;
}

/** A speaker's name and title above their words, or only their number. */
const props = defineProps<{
  /** The label from the transcript, such as "Speaker 3". */
  label: string;
  person?: SpeakerName | undefined;
}>();

/** What the check mark means, for a name that has one. */
const checked = computed(() => {
  if (props.person?.status === "confirmed") return "confirmed by a person";
  if (props.person?.status === "matched")
    return "matches the meeting’s records";
  return null;
});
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
    <span v-else-if="checked" class="transcript-speaker__about" :title="checked"
      >{{ " "
      }}<svg
        class="transcript-speaker__check"
        viewBox="0 0 12 12"
        aria-hidden="true"
      >
        <path d="M2 6.5 5 9.5 10 3" /></svg
      ><span class="visually-hidden">({{ checked }})</span></span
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

.transcript-speaker__check {
  width: 0.75em;
  height: 0.75em;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
