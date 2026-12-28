<script setup lang="ts">
import type { TranscriptBlock } from "../utils/transcript-blocks";
import type { SpeakerName } from "./TranscriptSpeaker.vue";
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
  /** Who the numbered speakers are, where that's known. */
  speakers?: SpeakerName[];
  passages: {
    start: number;
    text: string;
    href: string | null;
    /** Who said what, for a transcript with speaker labels. */
    turns?: { speaker: number | null; start: number; text: string }[];
  }[];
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
  /** Whether the page can play the recording this transcript is of. */
  playable?: boolean;
}>();

const emit = defineEmits<{
  /** Plays the recording from this many milliseconds. */
  play: [start: number];
}>();

/**
 * The artifact ID of the transcript being read, kept in the `transcript`
 * query parameter. Unknown or missing IDs fall back to the first transcript.
 */
const selected = defineModel<string | undefined>("selected");

const locale = useLocale();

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

/** The transcript being read; only its paragraphs are shown. */
const active = computed(() =>
  pickTranscript(props.transcripts, selected.value),
);
const many = computed(() => props.transcripts.length > 1);

/** The version picked in the selector, applied by its button. */
const choice = ref(active.value?.artifactId ?? "");
watch(
  () => active.value?.artifactId,
  (id) => {
    choice.value = id ?? "";
  },
);

/**
 * How each transcript is named in the selector: where its text came from,
 * the model for a machine transcript, its title when that alone tells two
 * apart, and when it was retrieved.
 */
const options = computed(() => {
  const kinds = props.transcripts.map((t) => {
    const origin = transcriptOriginLabels[t.origin] ?? "Transcript";
    return t.model ? `${origin} (${transcriptModelLabel(t.model)})` : origin;
  });
  return props.transcripts.map((t, i) => {
    const repeated = kinds.filter((k) => k === kinds[i]).length > 1;
    const name = repeated
      ? `${kinds[i]}, ${t.title ?? `recording ${i + 1}`}`
      : kinds[i];
    return {
      id: t.artifactId,
      label: `${name}, retrieved ${formatMeetingDate(t.retrievedAt, props.timeZone, locale)}`,
    };
  });
});

/** The active transcript's paragraphs, keeping only matches while finding. */
const shown = computed(() => {
  const passages = active.value?.passages ?? [];
  if (words.value.length === 0) return passages;
  return passages.filter((p) => {
    const lower = p.text.toLocaleLowerCase(locale);
    return words.value.every((w) => lower.includes(w));
  });
});

const matches = computed(() => shown.value.length);

/**
 * The page's address for the active transcript, with any words being found.
 * @param find Words to keep in the address.
 * @returns A path and query, such as `/meetings/…?transcript=…&find=roll`.
 */
function addressFor(find: string): string {
  const params = new URLSearchParams();
  if (many.value && active.value) {
    params.set("transcript", active.value.artifactId);
  }
  if (find) params.set("find", find);
  const search = params.toString();
  return search ? `${props.path}?${search}` : props.path;
}

/**
 * Switches to the version picked in the selector, keeping the address.
 * @returns Nothing.
 */
async function applyChoice(): Promise<void> {
  selected.value = choice.value;
  // The parent passes the choice back down before `active` follows it.
  await nextTick();
  keepFindInAddress();
}

/** Keeps the address in step with the words being found. */
function keepFindInAddress(): void {
  history.replaceState(
    history.state,
    "",
    `${addressFor(query.value.trim())}#transcript`,
  );
}

/**
 * Plays the recording from a paragraph in the page, and puts the paragraph
 * in the address, ready to share.
 * @param event A click on the paragraph's time.
 * @param start The paragraph's start, in ms.
 */
function playFrom(event: MouseEvent, start: number): void {
  if (!props.playable || !active.value || !isPlainClick(event)) return;
  event.preventDefault();
  emit("play", start);
  if (needle.value) return;
  const id = passageAnchor(active.value.artifactId, start);
  history.replaceState(history.state, "", `${addressFor("")}#${id}`);
}

/** Speaker labels written into the active transcript's text, if any. */
const speakers = computed(() =>
  speakerLabelPattern(active.value?.passages ?? []),
);

/**
 * What the page lists: the whole transcript by speaker, or, while finding,
 * each matching paragraph on its own with a link back to the full text.
 */
const blocks = computed<(TranscriptBlock & { context?: number })[]>(() => {
  const passages = active.value?.passages ?? [];
  return needle.value
    ? foundBlocks(passages, speakers.value, shown.value)
    : transcriptBlocks(passages, speakers.value);
});

const { can } = useViewer();

/** Whether the active transcript's speakers are numbered, so can be named. */
const numbered = computed(
  () => active.value?.passages.some((p) => p.turns) ?? false,
);

/** Names for the active transcript's labels, such as "Speaker 3". */
const names = computed(
  () =>
    new Map(
      (active.value?.speakers ?? []).map((s) => [`Speaker ${s.speaker}`, s]),
    ),
);
const guessed = computed(() =>
  [...names.value.values()].some((s) => s.status === "likely"),
);

/** Whether anyone is labeled, which puts times opposite the names on phones. */
const labeled = computed(() => blocks.value.some((b) => b.speaker));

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
  history.replaceState(history.state, "", `${addressFor("")}#${id}`);
  el?.querySelector("a")?.focus({ preventScroll: true });
}

/**
 * Follows a link to a paragraph of another version, or an older link that
 * numbered transcripts by position, by selecting that transcript and
 * scrolling to the paragraph.
 */
async function followHash(): Promise<void> {
  const target = parsePassageAnchor(decodeURIComponent(location.hash.slice(1)));
  if (!target) return;
  const transcript =
    "index" in target
      ? props.transcripts[target.index]
      : props.transcripts.find((t) => t.artifactId === target.artifactId);
  if (!transcript) return;
  const legacy = "index" in target;
  if (transcript.artifactId === active.value?.artifactId && !legacy) return;
  query.value = "";
  selected.value = transcript.artifactId;
  await nextTick();
  const id = passageAnchor(transcript.artifactId, target.start);
  history.replaceState(history.state, "", `${addressFor("")}#${id}`);
  document
    .querySelector(`#${CSS.escape(id)}`)
    ?.scrollIntoView({ block: "start" });
}

onMounted(() => {
  void followHash();
  const onHash = () => void followHash();
  window.addEventListener("hashchange", onHash);
  onBeforeUnmount(() => window.removeEventListener("hashchange", onHash));
});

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
</script>

<template>
  <section
    id="transcript"
    class="meeting-transcript"
    aria-labelledby="transcript-heading"
  >
    <h2 id="transcript-heading">Transcript</h2>
    <p v-if="!active" data-testid="no-transcript">
      <TranscriptStatusTag :status="status" />{{ " " }}{{ missing }}
    </p>
    <template v-else>
      <!-- Picks the version to read. A plain GET form, so it works without
           JavaScript and the choice stays in a shareable address. -->
      <form
        v-if="many"
        class="meeting-transcript__versions"
        :action="`${path}#transcript`"
        method="get"
        data-testid="transcript-versions"
        @submit.prevent="void applyChoice()"
      >
        <label for="transcript-version"
          >This meeting has {{ transcripts.length }} transcripts. Read</label
        >
        <div class="meeting-transcript__find-row">
          <select id="transcript-version" v-model="choice" name="transcript">
            <option v-for="o in options" :key="o.id" :value="o.id">
              {{ o.label }}
            </option>
          </select>
          <input
            v-if="needle"
            type="hidden"
            name="find"
            :value="query.trim()"
          />
          <button type="submit" class="button button--secondary">Show</button>
        </div>
      </form>
      <p class="meeting-transcript__about" data-testid="transcript-source">
        <AppTag :tone="active.origin === 'official' ? 'green' : 'yellow'">{{
          transcriptOriginLabels[active.origin] ?? "Transcript"
        }}</AppTag>
        {{ " " }}
        <template v-if="active.origin !== 'official'">
          Made by software<template v-if="active.model">
            ({{ transcriptModelLabel(active.model) }})</template
          >, so expect mistakes. The minutes are the official record.
        </template>
        <a :href="active.sourceUrl" rel="external noopener">{{
          isTranscriptAudioSource(active.sourceUrl)
            ? "Audio it was transcribed from"
            : "Caption file"
        }}</a
        >, retrieved
        {{ formatMeetingDate(active.retrievedAt, timeZone, locale) }}.
      </p>
      <p
        v-if="guessed || (numbered && can('propose'))"
        class="meeting-transcript__about"
        data-testid="speaker-names"
      >
        <template v-if="guessed"
          >Names marked “likely” were worked out by software from what was said,
          and nobody has checked them.{{ " " }}</template
        >
        <NuxtLink
          v-if="numbered && can('propose')"
          :to="`/speakers/suggest?transcript=${active.artifactId}`"
          >{{
            can("edit") ? "Name the speakers" : "Suggest speakers’ names"
          }}</NuxtLink
        >
      </p>
      <!-- With JavaScript this filters the paragraphs below as you type;
           without it, the form reloads the page with the same filter. -->
      <form
        class="meeting-transcript__find"
        role="search"
        aria-label="Transcript"
        :action="`${path}#transcript`"
        method="get"
        @submit.prevent="keepFindInAddress"
      >
        <label for="transcript-find">Find in the transcript</label>
        <div class="meeting-transcript__find-row">
          <input
            v-if="many"
            type="hidden"
            name="transcript"
            :value="active.artifactId"
          />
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
            :href="`${addressFor('')}#transcript`"
            class="button button--secondary"
            @click.prevent="
              query = '';
              keepFindInAddress();
            "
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
            “{{ query.trim() }}”<template v-if="many"> in this version</template
            >.
          </template>
        </p>
      </form>
      <nav
        v-if="!needle && marks(active.passages).length"
        class="meeting-transcript__marks"
        aria-label="Jump to a time"
      >
        <span aria-hidden="true">Jump to</span>
        <ul>
          <li v-for="mark in marks(active.passages)" :key="mark.start">
            <a :href="`#${passageAnchor(active.artifactId, mark.start)}`">{{
              mark.label
            }}</a>
          </li>
        </ul>
      </nav>
      <ol
        class="meeting-transcript__passages"
        :class="{ 'meeting-transcript__passages--labeled': labeled }"
      >
        <li
          v-for="(b, n) in blocks"
          :id="
            needle || b.start === null
              ? undefined
              : passageAnchor(active.artifactId, b.start)
          "
          :key="`${active.artifactId}-${b.start ?? `n${n}`}`"
          class="meeting-transcript__passage"
          :class="{ 'meeting-transcript__passage--vote': b.vote }"
        >
          <p v-if="b.vote" class="meeting-transcript__speaker">
            Motion and vote
          </p>
          <p v-else-if="b.speaker" class="meeting-transcript__speaker">
            <TranscriptSpeaker
              :label="b.speaker"
              :person="names.get(b.speaker)"
            />
          </p>
          <template v-if="b.start !== null">
            <a
              v-if="b.href"
              :href="b.href"
              rel="external noopener"
              class="meeting-transcript__time"
              @click="playFrom($event, b.start)"
              ><span class="visually-hidden">Play the recording from </span
              >{{ formatOffset(b.start) }}</a
            >
            <a
              v-else
              :href="passageHref(path, active.artifactId, b.start)"
              class="meeting-transcript__time"
              ><span class="visually-hidden">Link to </span
              >{{ formatOffset(b.start) }}</a
            >
          </template>
          <div class="meeting-transcript__words">
            <TranscriptVote
              v-if="b.vote"
              :lines="b.vote.lines"
              :anchors="
                needle
                  ? []
                  : b.vote.starts.map((s) =>
                      passageAnchor(active!.artifactId, s),
                    )
              "
              :mark="segments"
            />
            <p v-else>
              <HighlightedText v-if="needle" :segments="segments(b.text)" />
              <template v-else>{{ b.text }}</template>
            </p>
            <p v-if="b.context !== undefined">
              <a
                :href="passageHref(path, active.artifactId, b.context)"
                class="meeting-transcript__context"
                @click.prevent="
                  showInContext(passageAnchor(active.artifactId, b.context))
                "
                >Read in context<span class="visually-hidden">
                  from {{ formatOffset(b.context) }}</span
                ></a
              >
            </p>
          </div>
        </li>
      </ol>
    </template>
  </section>
</template>

<style scoped>
.meeting-transcript__about {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.meeting-transcript__versions {
  max-width: 44rem;
  margin-bottom: var(--space-2);
}

.meeting-transcript__versions label {
  display: block;
  margin-bottom: 0.25rem;
  font-size: var(--text-sm);
  font-weight: var(--weight-label);
}

.meeting-transcript__versions select {
  flex: 1;
  min-width: 0;
}

.meeting-transcript__find {
  max-width: 44rem;
  margin-bottom: var(--space-2);
}

.meeting-transcript__find label {
  display: block;
  margin-bottom: 0.25rem;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  font-weight: var(--weight-label);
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
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-variant-numeric: tabular-nums;
}

/* Jump marks are small quiet chips. */
.meeting-transcript__marks li a,
.meeting-transcript__marks li a:visited {
  display: inline-block;
  padding: 0.125rem 0.5rem;
  border-radius: var(--radius-sm);
  background: var(--color-paper-muted);
  color: var(--color-ink);
  text-decoration: none;
}

.meeting-transcript__marks li a:hover {
  background: var(--color-highlight-tint);
  color: var(--color-on-highlight-tint);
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

/* The speaker sits above their words, with the time in its own column. */
.meeting-transcript__passage {
  display: grid;
  grid-template:
    "time speaker" auto
    "time words" auto / 3.5rem minmax(0, 1fr);
  column-gap: var(--space-2);
  margin-bottom: 1.25rem;
  border-radius: var(--radius-sm);
  /* Clears the section bar that sticks to the top on phones, and the player
     while it's open. */
  scroll-margin-top: calc(4rem + var(--recording-height, 0rem));
}

.meeting-transcript__passage:target {
  background: var(--color-highlight-tint);
}

/* A vote stands apart in a box, since nobody in it is labeled. */
.meeting-transcript__passage--vote {
  padding: 0.75rem;
  border: var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--color-paper-muted);
}

.meeting-transcript__passage p + p {
  margin-top: var(--space-1);
}

.meeting-transcript__passage p {
  margin: 0;
  font-size: 1rem;
  line-height: 1.7;
}

.meeting-transcript__words {
  grid-area: words;
}

.meeting-transcript__passage .meeting-transcript__speaker {
  grid-area: speaker;
  font-weight: var(--weight-strong);
}

/* Times are quiet until pointed at; still underlined links. */
.meeting-transcript__time,
.meeting-transcript__time:visited {
  grid-area: time;
  justify-self: start;
  align-self: start;
  padding-top: 0.1875rem;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  text-decoration-color: var(--color-border);
}

.meeting-transcript__time:hover {
  color: var(--color-ink);
}

/* On phones the time sits above its paragraph, opposite the speaker if there is
   one, and the text is body size so more of the meeting fits on a screen. */
@media (max-width: 36rem) {
  .meeting-transcript__passage {
    grid-template:
      "speaker time" auto
      "words words" auto / minmax(0, 1fr) auto;
  }

  .meeting-transcript__passages:not(.meeting-transcript__passages--labeled)
    .meeting-transcript__passage {
    grid-template:
      "time" auto
      "words" auto / minmax(0, 1fr);
  }

  .meeting-transcript__passage p {
    font-size: var(--text-base);
    line-height: 1.6;
  }

  .meeting-transcript__speaker,
  .meeting-transcript__time,
  .meeting-transcript__time:visited {
    align-self: baseline;
    padding-top: 0;
  }
}
</style>
