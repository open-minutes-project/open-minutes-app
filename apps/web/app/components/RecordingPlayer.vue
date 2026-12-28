<script setup lang="ts">
/**
 * Plays a meeting's recording from its publisher (ADR 0020). Until someone
 * asks to play it, this is only a link, and nothing loads from the
 * publisher. Without JavaScript the link opens the recording there.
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

const opener = useTemplateRef<HTMLAnchorElement>("opener");
const frame = useTemplateRef<HTMLIFrameElement>("frame");
const media = useTemplateRef<HTMLMediaElement>("media");

/** The first moment asked for; later ones move the player that's open. */
const opened = ref<number | null>(null);
const failed = ref(false);
/** Whether YouTube's player takes commands yet. */
let ready = false;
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
  // Another moment was picked while the player loaded.
  const seconds = request.value?.seconds;
  if (seconds !== undefined && seconds !== opened.value) seekYoutube(seconds);
}

/** Goes to the kept place in a file and plays, once its length is known. */
function resumeFile(): void {
  if (!media.value) return;
  media.value.currentTime = place;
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

/**
 * Opens the player from its link, unless the link is being opened elsewhere.
 * @param event The click.
 */
async function open(event: MouseEvent): Promise<void> {
  if (!isPlainClick(event)) return;
  event.preventDefault();
  request.value = { seconds: props.recording.start };
  await nextTick();
  await nextTick();
  // The link is gone, so keyboard focus moves to what replaced it.
  (frame.value ?? media.value)?.focus();
}

/** Closes the player and returns to its link. */
async function close(): Promise<void> {
  request.value = null;
  await nextTick();
  await nextTick();
  opener.value?.focus();
}

onMounted(() => window.addEventListener("message", onMessage));
onBeforeUnmount(() => window.removeEventListener("message", onMessage));
</script>

<template>
  <section
    class="recording"
    :class="{ 'recording--open': opened !== null }"
    aria-label="Recording"
    data-testid="recording"
  >
    <template v-if="opened === null">
      <a
        ref="opener"
        :href="recording.href"
        class="button"
        rel="external noopener"
        @click="open"
        ><span aria-hidden="true">▶</span> Play the recording</a
      >
      <p class="recording__note">
        Plays from {{ recording.host }}, which then learns that you're watching.
        <NuxtLink to="/privacy#recordings">How recordings play</NuxtLink>
      </p>
    </template>
    <template v-else>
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
    </template>
  </section>
</template>

<style scoped>
.recording {
  margin-bottom: var(--space-3);
}

.recording__note {
  margin: var(--space-1) 0 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

/* Stays in view while the transcript scrolls under it. */
.recording--open {
  position: sticky;
  z-index: 1;
  top: 0;
  padding: var(--space-1) 0;
  border-bottom: var(--border-strong);
  background: var(--color-canvas);
}

/* YouTube asks for at least 200 by 200 pixels, with nothing over it. */
.recording__screen {
  display: block;
  width: min(100%, 26rem);
  height: 14.625rem;
  min-height: 200px;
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

/* Below the page's facts, and the section bar that sticks to the top. */
@media (max-width: 63.99rem) {
  .recording {
    margin-top: var(--space-3);
  }

  .recording--open {
    top: 2.625rem;
  }
}

@media (max-width: 36rem) {
  .recording__screen {
    height: 200px;
  }
}

/* On a short screen, such as a phone on its side, it would leave no room to
   read. */
@media (max-height: 32rem) {
  .recording--open {
    position: static;
  }
}
</style>
