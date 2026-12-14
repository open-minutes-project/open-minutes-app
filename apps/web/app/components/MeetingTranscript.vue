<script setup lang="ts">
/** One transcript, as the meeting API returns it. */
export interface TranscriptEntry {
  artifactId: string;
  title: string | null;
  origin: string;
  sourceUrl: string;
  retrievedAt: string;
  passages: { start: number; text: string; href: string | null }[];
}

const props = defineProps<{
  transcripts: TranscriptEntry[];
  /** The meeting's time zone, for the retrieval date. */
  timeZone: string;
  /** Whether the meeting has happened. */
  past: boolean;
  /** Whether a recording of the meeting is known. */
  recorded: boolean;
  /** The meeting's path, for links to each paragraph. */
  path: string;
}>();

const locale = useLocale();

/** Why there's no transcript, in one sentence. */
const missing = computed(() => {
  if (!props.past) return "The transcript will appear here after the meeting.";
  if (!props.recorded) {
    return "No recording of this meeting has been found, so there's no transcript yet.";
  }
  return "This meeting's recording hasn't been transcribed yet.";
});

/**
 * Whether a transcript was made from audio rather than a caption file.
 * @param url Where it was retrieved from.
 * @returns True for an audio file.
 */
function fromAudio(url: string): boolean {
  return /\.(?:mp3|m4a|mp4|wav|ogg)$/u.test(new URL(url).pathname);
}
</script>

<template>
  <section
    id="transcript"
    class="meeting-transcript"
    aria-labelledby="transcript-heading"
  >
    <h2 id="transcript-heading">Transcript</h2>
    <p v-if="transcripts.length === 0" data-testid="no-transcript">
      {{ missing }}
    </p>
    <div
      v-for="(t, index) in transcripts"
      :key="t.artifactId"
      class="meeting-transcript__one"
    >
      <h3 v-if="transcripts.length > 1">
        {{ t.title ?? `Recording ${index + 1}` }}
      </h3>
      <p class="meeting-transcript__about">
        <AppTag :tone="t.origin === 'official' ? 'green' : 'yellow'">{{
          transcriptOriginLabels[t.origin] ?? "Transcript"
        }}</AppTag>
        {{ " " }}
        <template v-if="t.origin !== 'official'">
          Made by software, so expect mistakes. The minutes are the official
          record.
        </template>
        <a :href="t.sourceUrl" rel="external noopener">{{
          fromAudio(t.sourceUrl)
            ? "Audio it was transcribed from"
            : "Caption file"
        }}</a
        >, retrieved {{ formatMeetingDate(t.retrievedAt, timeZone, locale) }}.
      </p>
      <ol class="meeting-transcript__passages">
        <li
          v-for="p in t.passages"
          :id="`t-${index}-${p.start}`"
          :key="p.start"
          class="meeting-transcript__passage"
        >
          <a
            v-if="p.href"
            :href="p.href"
            rel="external noopener"
            class="meeting-transcript__time"
            ><span class="visually-hidden">Play the recording from </span
            >{{ formatOffset(p.start) }}</a
          >
          <a
            v-else
            :href="`${path}#t-${index}-${p.start}`"
            class="meeting-transcript__time"
            ><span class="visually-hidden">Link to </span
            >{{ formatOffset(p.start) }}</a
          >
          <p>{{ p.text }}</p>
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.meeting-transcript__about {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.meeting-transcript__passages {
  padding: 0;
  list-style: none;
  max-width: 44rem;
}

.meeting-transcript__passage {
  display: grid;
  grid-template-columns: 4.5rem minmax(0, 1fr);
  gap: var(--space-3);
  margin-bottom: var(--space-3);
  scroll-margin-top: var(--space-5);
}

.meeting-transcript__passage:target {
  background: var(--color-highlight-tint);
}

.meeting-transcript__passage p {
  margin: 0;
  font-size: var(--text-lg);
  line-height: 1.6;
}

.meeting-transcript__time {
  font-variant-numeric: tabular-nums;
}

@media (max-width: 36rem) {
  .meeting-transcript__passage {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-1);
  }
}
</style>
