<script setup lang="ts">
/**
 * Plays a meeting's recording from its publisher (ADR 0020). Until someone
 * asks to play it, with `MeetingActions` or a transcript's time, nothing
 * shows here and nothing loads from the publisher.
 */
import type { PlayableRecording } from "../../shared/utils/recordings";

/** A moment to play from. Each new object is a new request. */
export interface PlayRequest {
  /** Seconds into the recording. */
  seconds: number;
}

const props = defineProps<{ recording: PlayableRecording }>();

/** What to play from, or null while the player is closed. */
const request = defineModel<PlayRequest | null>("request", { default: null });

const emit = defineEmits<{
  /** The player closed, so keyboard focus needs somewhere to go. */
  closed: [];
}>();

const frame = useTemplateRef<HTMLIFrameElement>("frame");
const media = useTemplateRef<HTMLMediaElement>("media");

/** The first moment asked for; later ones move the player that's open. */
const opened = ref<number | null>(null);
const failed = ref(false);
/** Whether YouTube's player takes commands yet. */
let ready = false;
/** Whether it was paused from here, perhaps before it had loaded. */
let held = false;
/** The last known place in a media file, to return to after a reload. */
let place = 0;
/** Whether a file was already asked for again since it last played. */
let retried = false;

const embedUrl = computed(() =>
  props.recording.kind === "youtube" && opened.value !== null
    ? youtubeEmbedUrl(
        props.recording.youtubeId,
        opened.value,
        window.location.origin,
      )
    : undefined,
);

/**
 * Sends a message to YouTube's player.
 * @param message The message.
 */
function post(message: string): void {
  frame.value?.contentWindow?.postMessage(message, youtubeOrigin);
}

/**
 * Moves YouTube's player to a moment and plays.
 * @param seconds Seconds into the video.
 */
function seekYoutube(seconds: number): void {
  post(youtubeCommand("seekTo", [seconds, true]));
  post(youtubeCommand("playVideo"));
}

/**
 * Hears from YouTube's player that it's ready, or that it can't play.
 * @param event A message to this window, from anyone.
 */
function onMessage(event: MessageEvent): void {
  if (event.origin !== youtubeOrigin) return;
  if (event.source !== frame.value?.contentWindow) return;
  const heard = readYoutubeEvent(event.data);
  if (heard === "error") failed.value = true;
  if (heard !== "ready") return;
  ready = true;
  if (held) {
    post(youtubeCommand("pauseVideo"));
    return;
  }
  // Another moment was picked while the player loaded.
  const seconds = request.value?.seconds;
  if (seconds !== undefined && seconds !== opened.value) seekYoutube(seconds);
}

/** Goes to the kept place in a file and plays, once its length is known. */
function resumeFile(): void {
  if (!media.value) return;
  media.value.currentTime = place;
  if (held) return;
  // Refused when the browser wants a press on its own controls first.
  media.value.play().catch(() => {});
}

/** Keeps the place in a file as it plays. */
function keepPlace(): void {
  // Also fires at 0 while a file reloads, before returning to its place.
  if (!media.value || media.value.seeking || media.value.paused) return;
  place = media.value.currentTime;
  retried = false;
}

/** Asks for a file once more, since its address can expire while it plays. */
function onFileError(): void {
  if (retried) {
    failed.value = true;
    return;
  }
  retried = true;
  media.value?.load();
}

watch(request, (next) => {
  if (!next) {
    opened.value = null;
    return;
  }
  place = next.seconds;
  held = false;
  if (opened.value === null || failed.value) {
    failed.value = false;
    ready = false;
    retried = false;
    opened.value = next.seconds;
  } else if (props.recording.kind === "youtube") {
    if (ready) seekYoutube(next.seconds);
  } else if (media.value && media.value.readyState > 0) {
    resumeFile();
  }
});

/** Moves keyboard focus to the player, once it's open. */
async function focus(): Promise<void> {
  await nextTick();
  await nextTick();
  const el = frame.value ?? media.value;
  el?.focus();
  el?.scrollIntoView({ block: "nearest" });
}

/** Pauses, keeping the place, as when the player goes out of sight. */
function pause(): void {
  if (opened.value === null) return;
  held = true;
  if (props.recording.kind === "youtube") post(youtubeCommand("pauseVideo"));
  else media.value?.pause();
}
defineExpose({ focus, pause });

/** Closes the player. */
async function close(): Promise<void> {
  request.value = null;
  await nextTick();
  await nextTick();
  emit("closed");
}

onMounted(() => window.addEventListener("message", onMessage));
onBeforeUnmount(() => window.removeEventListener("message", onMessage));
</script>

<template>
  <section
    v-if="opened !== null"
    class="recording"
    aria-label="Recording"
    data-testid="recording"
  >
    <p v-if="failed" class="recording__failed" role="alert">
      This recording can't be played here. Try it on {{ recording.host }}.
    </p>
    <iframe
      v-else-if="recording.kind === 'youtube'"
      ref="frame"
      class="recording__screen"
      :src="embedUrl"
      title="Recording on YouTube"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      allowfullscreen
      referrerpolicy="strict-origin-when-cross-origin"
      @load="post(youtubeListen)"
    />
    <component
      :is="recording.kind"
      v-else
      ref="media"
      :class="`recording__${recording.kind === 'video' ? 'screen' : 'sound'}`"
      :src="recording.src"
      aria-label="Recording"
      controls
      playsinline
      preload="auto"
      tabindex="0"
      @loadedmetadata="resumeFile"
      @timeupdate="keepPlace"
      @error="onFileError"
    />
    <p class="recording__actions">
      <a :href="recording.href" rel="external noopener"
        >Open on {{ recording.host }}</a
      >
      <button type="button" class="button button--secondary" @click="close">
        Close<span class="visually-hidden"> the recording</span>
      </button>
    </p>
  </section>
</template>

<style scoped>
/* Stays in view while reading. On wide screens it's beside the transcript; on
   phones it's under the view links, with the transcript scrolling below. */
.recording {
  position: sticky;
  z-index: 1;
  top: var(--views-bar, 0rem);
  margin-bottom: var(--space-3);
  padding: var(--space-1) 0;
  background: var(--color-canvas);
}

/* YouTube asks for at least 200 by 200 pixels, with nothing over it. */
.recording__screen {
  display: block;
  width: min(100%, 26rem);
  min-width: 200px;
  min-height: 200px;
  aspect-ratio: 16 / 9;
  border: 0;
  border-radius: var(--radius);
  background: #000;
}

.recording__sound {
  display: block;
  width: min(100%, 26rem);
}

.recording__failed {
  margin: 0;
}

.recording__actions {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  justify-content: space-between;
  max-width: 26rem;
  margin: var(--space-1) 0 0;
  font-size: var(--text-sm);
}

/* Beside the transcript, nothing scrolls behind it. A background there can draw
   a faint outline when the column starts on half a pixel. */
@media (min-width: 64rem) {
  .recording {
    background: none;
  }
}

@media (max-width: 63.99rem) {
  .recording {
    border-bottom: var(--border-strong);
  }

  .recording__screen {
    height: 200px;
    aspect-ratio: auto;
  }

  /* On a short screen, such as a phone on its side, it would leave no room to
     read. */
  @media (max-height: 32rem) {
    .recording {
      position: static;
    }
  }
}

@media print {
  .recording {
    display: none;
  }
}
</style>
