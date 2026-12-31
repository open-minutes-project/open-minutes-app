<script setup lang="ts">
import type { TranscriptBlock } from "../utils/transcript-blocks";
import type { TimedItem } from "../utils/transcript-marks";
import type { SpeakerName } from "./TranscriptSpeaker.vue";

/** One transcript, as the meeting API returns it. */
export interface TranscriptEntry {
  artifactId: string;
  title: string | null;
  origin: string | null;
  provenance?: import("@pma/db").RecordProvenance;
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
  /** The meeting's path, for links to each paragraph. */
  path: string;
  /** The meeting's TypeID; without it, moments can't be saved. */
  meetingId?: string;
  /** Words to find when the page opens, such as from a search result. */
  find?: string;
  /** Whether the page can play the recording this transcript is of. */
  playable?: boolean;
  /** Whether the player in the `player` slot is open. */
  playing?: boolean;
  /** Agenda items with a time, each in one of the transcripts. */
  items?: (TimedItem & { artifactId: string })[];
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

/** Where to jump to in the transcript being read. */
const marks = computed(() =>
  transcriptMarks(
    active.value?.passages ?? [],
    (props.items ?? []).filter(
      (i) => i.artifactId === active.value?.artifactId,
    ),
  ),
);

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
    const origin = recordOriginLabel(t.origin);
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

const { can, offers } = useViewer();

const { isSaved } = useSaved(props.meetingId);
const list = useTemplateRef<HTMLElement>("list");
const saver = useTemplateRef("saver");
// The control for saving sits inside a paragraph, which may be about to go.
watch(
  () => [active.value?.artifactId, needle.value],
  () => saver.value?.release(),
  { flush: "pre" },
);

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
  [...names.value.values()].some(
    (s) => s.status === "likely" || s.status === "matched",
  ),
);

/** Whether anyone is labeled, which puts times opposite the names on phones. */
const labeled = computed(() => blocks.value.some((b) => b.speaker));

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
</script>

<template>
  <div
    class="meeting-transcript"
    :class="{ 'meeting-transcript--playing': playing }"
  >
    <!-- Beside the transcript on wide screens, and above it on phones. -->
    <div class="meeting-transcript__side">
      <slot name="player" />
      <TranscriptJumps
        v-if="active && !needle"
        :marks="marks"
        :artifact-id="active.artifactId"
      />
    </div>
    <template v-if="active">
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
        {{ recordOriginLabel(active.origin)
        }}<template v-if="active.origin !== 'official'"
          ><template v-if="active.model">
            by {{ transcriptModelLabel(active.model) }}</template
          >, so expect mistakes. The minutes are the official record</template
        >.
        <a :href="active.sourceUrl" rel="external noopener">{{
          isTranscriptAudioSource(active.sourceUrl)
            ? "Audio it was transcribed from"
            : "Caption file"
        }}</a
        >, retrieved
        {{ formatMeetingDate(active.retrievedAt, timeZone, locale) }}.
      </p>
      <!-- One row, so the words start on a phone's first screen. -->
      <div class="meeting-transcript__details">
        <RecordSource
          v-if="active.provenance"
          :source="active.provenance"
          :time-zone="timeZone"
        />
        <NuxtLink
          v-if="numbered && offers('suggest:speakers')"
          :to="`/speakers/suggest?transcript=${active.artifactId}`"
          >{{
            can("edit") ? "Name the speakers" : "Suggest speakers’ names"
          }}</NuxtLink
        >
      </div>
      <p
        v-if="guessed"
        class="meeting-transcript__about"
        data-testid="speaker-names"
      >
        Software worked out who is speaking. A check mark means the name also
        matches the meeting’s agenda or minutes, or a person confirmed it;
        “likely” means it’s less certain.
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
        <label for="transcript-find" class="visually-hidden"
          >Find in the transcript</label
        >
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
            placeholder="Find in the transcript"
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
      <p v-if="meetingId" class="meeting-transcript__hint">
        Tap a paragraph to save that moment.
      </p>
      <ol
        ref="list"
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
          :data-start="b.start"
          class="meeting-transcript__passage"
          :class="{
            'meeting-transcript__passage--vote': b.vote,
            'meeting-transcript__passage--short': b.short,
          }"
        >
          <span
            v-if="isSaved(active.artifactId, b.start)"
            class="meeting-transcript__saved"
            ><SaveMark filled /><span class="visually-hidden"
              >Saved moment</span
            ></span
          >
          <p v-if="b.vote" class="meeting-transcript__speaker">
            {{ b.vote.rollCall ? "Roll call" : "Motion and vote" }}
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
              :roll-call="b.vote.rollCall"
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
      <SaveMoment
        v-if="meetingId"
        ref="saver"
        :meeting-id="meetingId"
        :path="path"
        :artifact-id="active.artifactId"
        :list="list"
      />
    </template>
  </div>
</template>

<style scoped>
/* Paragraphs jumped to land below the player, where it's above them. */
.meeting-transcript--playing {
  --recording-height: 16.5rem;
}

@media (max-height: 32rem) {
  .meeting-transcript--playing {
    --recording-height: 0rem;
  }
}

/* On phones the player sticks for the whole transcript, not only its box. */
.meeting-transcript__side {
  display: contents;
}

@media (min-width: 64rem) {
  .meeting-transcript {
    --recording-height: 0rem;

    display: grid;
    grid-template-columns: minmax(0, 44rem) minmax(0, 1fr);
    column-gap: var(--space-5);
  }

  .meeting-transcript > * {
    grid-column: 1;
  }

  /* As tall as the transcript, so the player stays in view beside it. */
  .meeting-transcript__side {
    display: block;
    grid-row: 1 / span 20;
    grid-column: 2;
  }
}

.meeting-transcript__about {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.meeting-transcript__details {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: var(--space-3);
  font-size: var(--text-sm);
}

.meeting-transcript__details > [open] {
  flex-basis: 100%;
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
  position: relative;
  display: grid;
  grid-template:
    "time speaker" auto
    "time words" auto / 3.5rem minmax(0, 1fr);
  column-gap: var(--space-2);
  margin-bottom: 1.25rem;
  border-radius: var(--radius-sm);
  /* Clears the view links that stick to the top, the player above it, and the
     control for saving it. */
  scroll-margin-top: calc(
    var(--views-bar, 0rem) + 2rem + var(--recording-height, 0rem)
  );
}

/* In the margin, so it takes nothing from the time or the words. */
.meeting-transcript__saved {
  position: absolute;
  top: 0.375rem;
  right: calc(100% + 0.125rem);
  line-height: 0;
}

.meeting-transcript__saved .save-mark {
  width: 0.875rem;
}

/* With a mouse, the control for saving shows by itself. */
.meeting-transcript__hint {
  margin: 0 0 var(--space-2);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

@media (hover: hover), print {
  .meeting-transcript__hint {
    display: none;
  }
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

/* A run of short replies takes a line for each. */
.meeting-transcript__passage--short {
  grid-template: "time speaker words" auto / 3.5rem fit-content(60%) minmax(
      0,
      1fr
    );
  margin-bottom: 0.25rem;
}

.meeting-transcript__passage--short
  + .meeting-transcript__passage:not(.meeting-transcript__passage--short) {
  margin-top: 1.25rem;
}

.meeting-transcript__passage p + p {
  margin-top: var(--space-1);
}

.meeting-transcript__passage p {
  margin: 0;
  font-size: var(--text-base);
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

  .meeting-transcript__passage--short {
    grid-template: "speaker words time" auto / fit-content(60%) minmax(
        0,
        1fr
      ) auto;
    column-gap: var(--space-1);
  }

  .meeting-transcript__passages:not(.meeting-transcript__passages--labeled)
    .meeting-transcript__passage {
    grid-template:
      "time" auto
      "words" auto / minmax(0, 1fr);
  }

  .meeting-transcript__passage p {
    line-height: 1.6;
  }

  .meeting-transcript__count {
    min-height: 0;
  }

  .meeting-transcript__speaker,
  .meeting-transcript__time,
  .meeting-transcript__time:visited {
    align-self: baseline;
    padding-top: 0;
  }
}
</style>
