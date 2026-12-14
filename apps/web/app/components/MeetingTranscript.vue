<script setup lang="ts">
import type { TranscriptStatus } from "./TranscriptStatusTag.vue";

/** One transcript, as the meeting API returns it. */
export interface TranscriptEntry {
  artifactId: string;
  title: string | null;
  origin: string;
  sourceUrl: string;
  retrievedAt: string;
  /** The model that made a machine transcript. */
  model?: string | null;
  passages: { start: number; text: string; href: string | null }[];
}

const props = defineProps<{
  transcripts: TranscriptEntry[];
  /** The meeting's time zone, for the retrieval date. */
  timeZone: string;
  /** Whether the meeting has a transcript, or why not. */
  status: TranscriptStatus;
  /** The meeting's path, for links to each paragraph. */
  path: string;
  /** Words to find when the page opens, such as from a search result. */
  find?: string;
}>();

const locale = useLocale();

/**
 * A short capitalized phrase before a colon, not crossing the end of a
 * sentence: maybe a speaker's name.
 */
const candidateLabel = /(?:^|\s)([A-Z][^\s:.?!]*(?: [^\s:.?!]+){0,4}):\s/gu;

/**
 * Words to find in the transcript; paragraphs holding all of them are shown
 * alone. The server applies a `find` query too, so this works without
 * JavaScript.
 */
const query = ref(props.find ?? "");
const needle = computed(() => query.value.trim().toLocaleLowerCase(locale));
const words = computed(() => needle.value.split(/\s+/u).filter(Boolean));

/**
 * Splits text around each found word, for highlighting.
 * @param text A paragraph.
 * @returns Runs of text, each marked as a match or not.
 */
function segments(text: string): { text: string; match: boolean }[] {
  const lower = text.toLocaleLowerCase(locale);
  const hit = Array.from({ length: text.length }, () => false);
  for (const word of words.value) {
    for (
      let at = lower.indexOf(word);
      at !== -1;
      at = lower.indexOf(word, at + 1)
    ) {
      hit.fill(true, at, at + word.length);
    }
  }
  const runs: { text: string; match: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = runs.at(-1);
    if (last && last.match === hit[i]) last.text += text[i];
    else runs.push({ text: text[i]!, match: hit[i]! });
  }
  return runs;
}

/** Each transcript's paragraphs, keeping only matches while finding. */
const shown = computed(() =>
  props.transcripts.map((t) =>
    words.value.length > 0
      ? t.passages.filter((p) => {
          const lower = p.text.toLocaleLowerCase(locale);
          return words.value.every((w) => lower.includes(w));
        })
      : t.passages,
  ),
);

const matches = computed(() =>
  shown.value.reduce((sum, passages) => sum + passages.length, 0),
);

/**
 * Speaker labels written into each transcript's text, such as "Speaker 3
 * (Committee):" in a Zoom transcript. A short capitalized phrase before a
 * colon counts only if it recurs, so a sentence with a colon isn't taken for
 * a speaker.
 */
const speakers = computed(() =>
  props.transcripts.map((t) => {
    const counts = new Map<string, number>();
    for (const p of t.passages) {
      for (const m of p.text.matchAll(candidateLabel)) {
        counts.set(m[1]!, (counts.get(m[1]!) ?? 0) + 1);
      }
    }
    const labels = [...counts]
      .filter(([, n]) => n >= 3)
      .map(([label]) => label)
      .toSorted((x, y) => y.length - x.length)
      .map((label) => label.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
    return labels.length > 0
      ? new RegExp(`(?:^|\\s)(${labels.join("|")}):\\s+`, "u")
      : null;
  }),
);

/**
 * Splits a paragraph into turns at each speaker label, merging a speaker's
 * consecutive turns so the label shows only when the speaker changes.
 * @param text A paragraph.
 * @param index Which transcript it's from.
 * @returns Each turn's speaker (null before any label) and words.
 */
function turns(
  text: string,
  index: number,
): { speaker: string | null; text: string }[] {
  const label = speakers.value[index];
  const parts = label ? text.split(new RegExp(label, "gu")) : [text];
  const out: { speaker: string | null; text: string }[] = [];
  if (parts[0]!.trim()) out.push({ speaker: null, text: parts[0]!.trim() });
  for (let i = 1; i < parts.length; i += 2) {
    const speaker = parts[i]!;
    const said = parts[i + 1]!.trim();
    const last = out.at(-1);
    if (last?.speaker === speaker) last.text += ` ${said}`;
    else out.push({ speaker, text: said });
  }
  return out;
}

/**
 * Points in a transcript to jump to: every 15 minutes, or every 30 for
 * meetings over three hours, each landing on the first paragraph from then.
 * @param passages The transcript's paragraphs.
 * @returns Each mark's label and the paragraph's start.
 */
function marks(
  passages: TranscriptEntry["passages"],
): { label: string; start: number }[] {
  const first = passages[0]?.start ?? 0;
  const end = passages.at(-1)?.start ?? 0;
  const step = (end > 3 * 3_600_000 ? 30 : 15) * 60_000;
  const out: { label: string; start: number }[] = [];
  // The first mark comes after the opening paragraph, which is just below.
  for (
    let mark = Math.floor(first / step) * step + step;
    mark <= end;
    mark += step
  ) {
    const p = passages.find((x) => x.start >= mark);
    if (p && out.at(-1)?.start !== p.start) {
      out.push({ label: formatOffset(mark), start: p.start });
    }
  }
  return out.length > 1 ? out : [];
}

/**
 * Leaves find mode and scrolls to a paragraph in the full transcript.
 * @param id The paragraph's element ID.
 */
async function showInContext(id: string): Promise<void> {
  query.value = "";
  await nextTick();
  const el = document.querySelector(`#${CSS.escape(id)}`);
  el?.scrollIntoView({ block: "start" });
  // Drops any `find` from the address, so a reload shows the full transcript.
  history.replaceState(history.state, "", `${props.path}#${id}`);
  el?.querySelector("a")?.focus({ preventScroll: true });
}

/** Why there's no transcript, in one sentence. */
const missing = computed(
  () => missingText[props.status] ?? missingText.waiting,
);

const missingText: Partial<Record<TranscriptStatus, string>> = {
  upcoming: "The transcript will appear here after the meeting.",
  not_held:
    "This meeting wasn't held as scheduled, so there's no transcript of it.",
  transcribing:
    "The recording is being transcribed now. The transcript will appear here when it's done, usually within a day.",
  waiting:
    "This meeting's recording is waiting to be transcribed. The transcript will appear here when it's done.",
  unavailable:
    "A recording of this meeting was found, but its audio can't be fetched to transcribe yet. We'll keep trying.",
  no_recording:
    "No recording of this meeting has been found, so there's no transcript yet.",
};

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
      <TranscriptStatusTag :status="status" />{{ " " }}{{ missing }}
    </p>
    <!-- With JavaScript this filters the paragraphs below as you type;
         without it, the form reloads the page with the same filter. -->
    <form
      v-else
      class="meeting-transcript__find"
      role="search"
      aria-label="Transcript"
      :action="`${path}#transcript`"
      method="get"
      @submit.prevent
    >
      <label for="transcript-find">Find in the transcript</label>
      <div class="meeting-transcript__find-row">
        <input
          id="transcript-find"
          v-model="query"
          type="search"
          name="find"
          autocomplete="off"
          enterkeyhint="search"
        />
        <a
          v-if="needle"
          :href="`${path}#transcript`"
          class="button button--secondary"
          @click.prevent="query = ''"
          >Clear</a
        >
        <button v-else type="submit" class="button button--secondary">
          Find
        </button>
      </div>
      <p
        class="meeting-transcript__count"
        role="status"
        data-testid="transcript-matches"
      >
        <template v-if="needle">
          {{
            matches === 0
              ? "No paragraphs mention"
              : matches === 1
                ? "1 paragraph mentions"
                : `${matches} paragraphs mention`
          }}
          “{{ query.trim() }}”.
        </template>
      </p>
    </form>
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
          Made by software<template v-if="t.model">
            ({{ transcriptModelLabel(t.model) }})</template
          >, so expect mistakes. The minutes are the official record.
        </template>
        <a :href="t.sourceUrl" rel="external noopener">{{
          fromAudio(t.sourceUrl)
            ? "Audio it was transcribed from"
            : "Caption file"
        }}</a
        >, retrieved {{ formatMeetingDate(t.retrievedAt, timeZone, locale) }}.
      </p>
      <nav
        v-if="!needle && marks(t.passages).length"
        class="meeting-transcript__marks"
        :aria-label="
          transcripts.length > 1
            ? `Jump to a time in ${t.title ?? `recording ${index + 1}`}`
            : 'Jump to a time'
        "
      >
        <span aria-hidden="true">Jump to</span>
        <ul>
          <li v-for="mark in marks(t.passages)" :key="mark.start">
            <a :href="`#t-${index}-${mark.start}`">{{ mark.label }}</a>
          </li>
        </ul>
      </nav>
      <ol class="meeting-transcript__passages">
        <li
          v-for="p in shown[index]"
          :id="needle ? undefined : `t-${index}-${p.start}`"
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
          <div class="meeting-transcript__turns">
            <p v-for="(turn, n) in turns(p.text, index)" :key="n">
              <strong v-if="turn.speaker">{{ turn.speaker }}:</strong>
              {{ " " }}
              <HighlightedText v-if="needle" :segments="segments(turn.text)" />
              <template v-else>{{ turn.text }}</template>
            </p>
            <p v-if="needle">
              <a
                :href="`${path}#t-${index}-${p.start}`"
                class="meeting-transcript__context"
                @click.prevent="showInContext(`t-${index}-${p.start}`)"
                >Read in context<span class="visually-hidden">
                  from {{ formatOffset(p.start) }}</span
                ></a
              >
            </p>
          </div>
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

.meeting-transcript__find {
  max-width: 44rem;
  margin-bottom: var(--space-2);
}

.meeting-transcript__find label {
  display: block;
  margin-bottom: 0.25rem;
  font-weight: 700;
}

.meeting-transcript__find-row {
  display: flex;
  gap: var(--space-1);
}

.meeting-transcript__find-row input {
  flex: 1;
  min-width: 0;
}

.meeting-transcript__count {
  min-height: 1lh;
  margin: 0.25rem 0 0;
  font-size: var(--text-sm);
}

/* Time marks wrap as a row of small links. */
.meeting-transcript__marks {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem var(--space-1);
  align-items: baseline;
  margin-bottom: var(--space-2);
  font-size: var(--text-sm);
}

.meeting-transcript__marks span {
  color: var(--color-ink-muted);
}

.meeting-transcript__marks ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-variant-numeric: tabular-nums;
}

.meeting-transcript__context {
  font-size: var(--text-sm);
  white-space: nowrap;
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
  /* Clears the section bar that sticks to the top on phones. */
  scroll-margin-top: 4rem;
}

.meeting-transcript__passage:target {
  background: var(--color-highlight-tint);
}

.meeting-transcript__passage p + p {
  margin-top: var(--space-1);
}

.meeting-transcript__passage p {
  margin: 0;
  font-size: var(--text-lg);
  line-height: 1.6;
}

.meeting-transcript__time {
  font-variant-numeric: tabular-nums;
}

/* On phones the time sits above its paragraph, and the text is body size so
   more of the meeting fits on a screen. */
@media (max-width: 36rem) {
  .meeting-transcript__passage {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }

  .meeting-transcript__passage p {
    font-size: var(--text-base);
    line-height: 1.55;
  }

  .meeting-transcript__time {
    font-size: var(--text-sm);
  }
}
</style>
