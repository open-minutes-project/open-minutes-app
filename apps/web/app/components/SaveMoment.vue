<script setup lang="ts">
/**
 * One control for the whole transcript, which can have many hundreds of
 * paragraphs. It moves into the paragraph being pointed at, tapped, reached
 * with the keyboard, or named in the address, and saves that one. It comes
 * after the paragraph's time and words, so Tab goes from the time to it.
 */
const props = defineProps<{
  meetingId: string;
  /** The meeting's page, for coming back after signing in. */
  path: string;
  artifactId: string;
  /** The list of paragraphs. Those with a time have it in `data-start`. */
  list: HTMLElement | null;
}>();

const { viewer, can } = useViewer();
const { isSaved, change } = useSaved(props.meetingId);

/** The paragraph the control is in. */
const paragraph = shallowRef<HTMLElement | null>(null);
const start = ref(0);
const busy = ref(false);
const problem = ref("");
const added = computed(() => isSaved(props.artifactId, start.value));
const control = useTemplateRef<HTMLElement>("control");

/**
 * Moves the control to a paragraph.
 * @param at Something in the list. A paragraph without a time goes on from
 *   the one before it.
 */
function choose(at: EventTarget | null): void {
  let item = at instanceof Element ? at.closest<HTMLElement>("li") : null;
  while (item && !item.dataset.start) {
    item = item.previousElementSibling as HTMLElement | null;
  }
  if (!item || item === paragraph.value) return;
  paragraph.value = item;
  start.value = Number(item.dataset.start);
  problem.value = "";
}

/**
 * Follows the mouse, unless the keyboard is on the control: moving it would
 * lose their place.
 * @param event The pointer reaching something in the list.
 */
function onPoint(event: PointerEvent): void {
  if (event.pointerType !== "mouse") return;
  if (control.value?.querySelector(":focus-visible")) return;
  choose(event.target);
}

const onReach = (event: Event) => choose(event.target);

/** Chooses the paragraph the address names, such as after signing in. */
function onAddress(): void {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!parsePassageAnchor(id)) return;
  const target = document.querySelector(`#${CSS.escape(id)}`);
  if (target && props.list?.contains(target)) choose(target);
}

watch(
  () => props.list,
  (list, _, onCleanup) => {
    if (!list) return;
    const listening = new AbortController();
    const { signal } = listening;
    list.addEventListener("pointerover", onPoint, { signal });
    list.addEventListener("focusin", onReach, { signal });
    list.addEventListener("click", onReach, { signal });
    globalThis.addEventListener("hashchange", onAddress, { signal });
    onCleanup(() => listening.abort());
    onAddress();
  },
  { immediate: true, flush: "post" },
);

/** Lets go of the paragraph, before the list drops it. */
function release(): void {
  paragraph.value = null;
}
defineExpose({ release });

const signIn = computed(() => ({
  path: "/sign-in",
  query: { next: passageHref(props.path, props.artifactId, start.value) },
}));

/** Saves the paragraph, or removes it. */
async function send(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  const at = start.value;
  const result = await change(!added.value, {
    artifactId: props.artifactId,
    start: at,
  });
  if (at === start.value) {
    problem.value = result === "done" ? "" : saveProblems[result];
  }
  busy.value = false;
}
</script>

<template>
  <Teleport v-if="paragraph" :to="paragraph">
    <div ref="control" class="save-moment">
      <NuxtLink
        v-if="viewer.role === 'public'"
        :to="signIn"
        class="button button--secondary save-moment__button"
        rel="nofollow"
        ><SaveMark />Save this moment<span class="visually-hidden">
          at {{ formatOffset(start) }}</span
        ></NuxtLink
      >
      <button
        v-else-if="can('saved:manage')"
        type="button"
        class="button button--secondary save-moment__button"
        @click="send"
      >
        <SaveMark :filled="added" />
        <span v-if="added"
          >Saved<span class="visually-hidden">
            moment at {{ formatOffset(start) }} (press to remove)</span
          ></span
        >
        <span v-else
          >Save this moment<span class="visually-hidden">
            at {{ formatOffset(start) }}</span
          ></span
        >
      </button>
      <p role="status" class="save-moment__problem">{{ problem }}</p>
    </div>
  </Teleport>
</template>

<style scoped>
/* In the gap above the paragraph, so nothing moves and the time stays clear. */
.save-moment {
  position: absolute;
  z-index: 1;
  right: 0;
  bottom: calc(100% - 0.25rem);
  display: grid;
  justify-items: end;
}

.save-moment__button {
  min-height: 1.75rem;
  padding: 0.125rem 0.625rem;
}

.save-moment .save-moment__problem {
  max-width: 18rem;
  margin: 0.25rem 0 0;
  padding: 0.25rem 0.5rem;
  border: var(--border-strong);
  border-radius: var(--radius);
  background: var(--color-paper);
  font-size: var(--text-sm);
  line-height: 1.4;
}

.save-moment .save-moment__problem:empty {
  margin: 0;
  padding: 0;
  border: 0;
}

@media print {
  .save-moment {
    display: none;
  }
}
</style>
