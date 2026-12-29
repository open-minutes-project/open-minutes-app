<script setup lang="ts">
import type { MeetingView, MeetingViewLink } from "~/utils/meeting-views";

/**
 * The parts of a meeting's page, shown one at a time. Links switch between
 * them, so each has an address. The server can't see the part of an address
 * after "#", so until JavaScript runs, and without it, CSS shows the view the
 * address points into. Every view prints.
 */
const props = defineProps<{
  views: MeetingViewLink[];
  /** The view to open when the address names none. */
  first: MeetingView;
}>();

/** The view that's open, or null until JavaScript runs. */
const view = defineModel<MeetingView | null>("view", { default: null });

defineSlots<Partial<Record<MeetingView, () => unknown>>>();

const bar = useTemplateRef<HTMLElement>("bar");

/**
 * The element an address points to.
 * @param hash Such as "#agenda".
 * @returns The element, if it's on the page.
 */
function targetOf(hash: string): HTMLElement | null {
  const id = decodeURIComponent(hash.slice(1));
  return id ? document.querySelector(`#${CSS.escape(id)}`) : null;
}

/**
 * The view an address points into.
 * @param hash Such as "#agenda" or "#agenda_item_…".
 * @returns The view, or null when it points elsewhere on the page.
 */
function viewOf(hash: string): MeetingView | null {
  if (hash.length < 2) return props.first;
  // A paragraph may be in a transcript version that isn't showing yet.
  if (parsePassageAnchor(decodeURIComponent(hash.slice(1)))) {
    return "transcript";
  }
  const section = targetOf(hash)?.closest<HTMLElement>("[data-view-name]");
  return (section?.dataset.viewName as MeetingView | undefined) ?? null;
}

/**
 * Opens a view and goes to its start, unless its links are still in place
 * near the top of the page, where moving would only hide the heading.
 * @param name The view.
 */
async function open(name: MeetingView): Promise<void> {
  view.value = name;
  await nextTick();
  if ((bar.value?.getBoundingClientRect().top ?? 1) > 0) return;
  targetOf(`#${name}`)?.scrollIntoView({ block: "start" });
}

/** Opens what the address points to, as after a link or the Back button. */
async function follow(): Promise<void> {
  const { hash } = location;
  const name = viewOf(hash);
  if (!name || !props.views.some((v) => v.name === name)) {
    view.value ??= props.first;
    return;
  }
  if (hash === `#${name}` || hash.length < 2) {
    await open(name);
    return;
  }
  view.value = name;
  await nextTick();
  targetOf(hash)?.scrollIntoView({ block: "start" });
}

/**
 * Opens a view as its link does, keeping the last one for the Back button.
 * @param name The view.
 */
async function show(name: MeetingView): Promise<void> {
  if (view.value !== name) {
    const state = (history.state ?? {}) as Record<string, unknown>;
    history.pushState(
      Object.assign({}, state, { position: Number(state.position ?? 0) + 1 }),
      "",
      `#${name}`,
    );
  }
  await open(name);
}
defineExpose({ show });

/**
 * Follows a view's link in place.
 * @param event The click.
 * @param name The view.
 */
function onLink(event: MouseEvent, name: MeetingView): void {
  if (!isPlainClick(event)) return;
  event.preventDefault();
  void show(name);
}

onMounted(() => {
  void follow();
  const onHash = () => void follow();
  window.addEventListener("hashchange", onHash);
  onBeforeUnmount(() => window.removeEventListener("hashchange", onHash));
});
</script>

<template>
  <div
    class="meeting-views"
    :class="{ 'meeting-views--one': views.length < 2 }"
    :data-view="view ?? undefined"
  >
    <nav
      v-if="views.length > 1"
      ref="bar"
      class="meeting-views__links"
      aria-label="Views of this meeting"
    >
      <ul>
        <li v-for="v in views" :key="v.name">
          <a
            :href="`#${v.name}`"
            :class="{ 'meeting-views__first': v.name === first }"
            :aria-current="view === v.name ? 'true' : undefined"
            @click="onLink($event, v.name)"
            >{{ v.label
            }}<template v-if="v.count"
              >{{ " "
              }}<span class="meeting-views__count">{{
                v.count
              }}</span></template
            ></a
          >
        </li>
      </ul>
    </nav>
    <section
      v-for="v in views"
      :id="v.name"
      :key="v.name"
      class="meeting-view"
      :class="{
        'meeting-view--first': v.name === first,
        'meeting-view--open': view === v.name,
      }"
      :data-view-name="v.name"
      :aria-labelledby="`${v.name}-heading`"
    >
      <h2 :id="`${v.name}-heading`" class="meeting-view__heading">
        {{ v.label }}
      </h2>
      <slot :name="v.name" />
    </section>
  </div>
</template>

<style scoped>
.meeting-views {
  /* How much of the top of the screen the links take. */
  --views-bar: 2.875rem;
}

.meeting-views--one {
  --views-bar: 0rem;
}

.meeting-view {
  scroll-margin-top: calc(var(--views-bar) + var(--space-2));
}

@media print {
  .meeting-views__links {
    display: none;
  }
}

@media screen {
  /* The link names the view, so its heading is only read out. */
  .meeting-views:not(.meeting-views--one) .meeting-view__heading {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .meeting-view {
    display: none;
  }

  .meeting-view--open {
    display: block;
  }

  /* Before JavaScript: what the address points into, or else the first. */
  .meeting-views:not([data-view]) > .meeting-view:is(:target, :has(:target)) {
    display: block;
  }

  .meeting-views:not([data-view]):not(
      :has(> .meeting-view:target, > .meeting-view :target)
    )
    > .meeting-view--first {
    display: block;
  }
}

/* The links stay in reach at the top of the screen. */
.meeting-views__links {
  position: sticky;
  z-index: 2;
  top: 0;
  margin: 0 calc(-1 * var(--page-gutter)) var(--space-3);
  padding: 0 var(--page-gutter);
  background: var(--color-canvas);
}

.meeting-views__links ul {
  display: flex;
  gap: var(--space-3);
  max-width: none;
  margin: 0;
  padding: 0;
  border-bottom: var(--border-strong);
  list-style: none;
}

.meeting-views__links a,
.meeting-views__links a:visited {
  display: inline-block;
  padding: 0.625rem 0;
  border-bottom: 3px solid transparent;
  color: var(--color-ink-muted);
  font-weight: var(--weight-strong);
  line-height: 1.375;
  text-decoration: none;
}

.meeting-views__links a:hover {
  color: var(--color-ink);
}

.meeting-views__count {
  font-weight: 400;
}

/* The open view's link, with JavaScript and then without it. */
.meeting-views__links a[aria-current],
.meeting-views:not([data-view]):not(
    :has(> .meeting-view:target, > .meeting-view :target)
  )
  .meeting-views__first,
.meeting-views:not([data-view]):has(#transcript:is(:target, :has(:target)))
  a[href="#transcript"],
.meeting-views:not([data-view]):has(#agenda:is(:target, :has(:target)))
  a[href="#agenda"],
.meeting-views:not([data-view]):has(#records:is(:target, :has(:target)))
  a[href="#records"] {
  border-bottom-color: var(--color-highlight);
  color: var(--color-ink);
}

@media (max-width: 36rem) {
  .meeting-views__links {
    margin-bottom: var(--space-2);
  }
}
</style>
