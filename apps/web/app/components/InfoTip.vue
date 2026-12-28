<script setup lang="ts">
/**
 * An info icon with a short note or link beside it, shown on hover, on
 * keyboard focus and Enter, or by a tap.
 */
import infoIcon from "@iconify-icons/lucide/info";
import { Icon } from "@iconify/vue/offline";

defineProps<{
  /** What the note is about, for screen readers. */
  label: string;
}>();

const id = useId();
const root = useTemplateRef<HTMLSpanElement>("root");
const button = useTemplateRef<HTMLButtonElement>("button");
const shown = ref(false);

/**
 * Shows the note under a mouse. A tap also enters, just before its click.
 * @param event The pointer coming in or going out.
 */
function onHover(event: PointerEvent): void {
  if (event.pointerType !== "mouse") return;
  shown.value = event.type === "pointerenter";
}

/**
 * Shows or hides the note. A mouse already shows it by hovering.
 * @param event A click, tap or key press on the icon.
 */
function onPress(event: MouseEvent): void {
  const mouse = "pointerType" in event && event.pointerType === "mouse";
  shown.value = mouse || !shown.value;
}

/**
 * Hides the note when keyboard focus leaves it.
 * @param event The focus moving.
 */
function onFocusOut(event: FocusEvent): void {
  if (!root.value?.contains(event.relatedTarget as Node | null)) {
    shown.value = false;
  }
}

/** Hides the note, keeping keyboard focus if it was inside. */
function dismiss(): void {
  if (!shown.value) return;
  if (root.value?.contains(document.activeElement)) button.value?.focus();
  shown.value = false;
}

/**
 * Hides the note after a tap elsewhere, which may not move focus.
 * @param event A press anywhere on the page.
 */
function onOutside(event: PointerEvent): void {
  if (!root.value?.contains(event.target as Node)) shown.value = false;
}

/**
 * Hides the note on Escape, wherever the focus is.
 * @param event A key press.
 */
function onKey(event: KeyboardEvent): void {
  if (event.key === "Escape") dismiss();
}

onMounted(() => {
  document.addEventListener("pointerdown", onOutside);
  document.addEventListener("keydown", onKey);
});
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onOutside);
  document.removeEventListener("keydown", onKey);
});
</script>

<template>
  <span
    ref="root"
    class="info-tip"
    @pointerenter="onHover"
    @pointerleave="onHover"
    @focusout="onFocusOut"
  >
    <button
      ref="button"
      type="button"
      class="info-tip__button"
      :aria-label="label"
      :aria-expanded="shown"
      :aria-controls="id"
      @click="onPress"
    >
      <Icon :icon="infoIcon" aria-hidden="true" focusable="false" />
    </button>
    <span
      :id="id"
      class="info-tip__note"
      :class="{ 'info-tip__note--shown': shown }"
      ><span class="info-tip__box"><slot /></span
    ></span>
  </span>
</template>

<style scoped>
.info-tip {
  position: relative;
  display: inline-flex;
}

.info-tip__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius);
  background: none;
  color: var(--color-ink-muted);
  font-size: var(--text-lg);
  cursor: pointer;
}

.info-tip__button:hover {
  color: var(--color-ink);
}

/* The padding bridges the gap, so a mouse can reach a link in the note. */
.info-tip__note {
  position: absolute;
  z-index: 2;
  top: 100%;
  left: 50%;
  visibility: hidden;
  padding-top: 0.25rem;
  transform: translateX(-50%);
}

.info-tip__note--shown {
  visibility: visible;
}

.info-tip__box {
  display: block;
  padding: 0.375rem 0.625rem;
  border: var(--border-control);
  border-radius: var(--radius);
  background: var(--color-paper);
  color: var(--color-ink);
  font-size: var(--text-sm);
  white-space: nowrap;
}

@media (scripting: none) {
  .info-tip:hover .info-tip__note,
  .info-tip:focus-within .info-tip__note {
    visibility: visible;
  }
}
</style>
