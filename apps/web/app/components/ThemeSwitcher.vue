<script setup lang="ts">
/**
 * Picks the color theme: the device's setting, light or dark. A plain form
 * post to `/theme` without JavaScript; with it, the page changes in place.
 */
const theme = useTheme();
const route = useRoute();

const options: { value: Theme; label: string }[] = [
  { value: "system", label: "Device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/**
 * Applies the pressed button's theme without a page load, cross-fading to
 * the new colors where the browser can and motion is welcome.
 * @param event The form's submit event.
 */
function choose(event: SubmitEvent): void {
  const button = event.submitter;
  if (!(button instanceof HTMLButtonElement)) return;
  const next = parseTheme(button.value);
  const root = document.documentElement;
  const apply = (): void => {
    theme.value = next;
    // Set now, not when the head next updates, so the transition sees it.
    if (next === "system") delete root.dataset.theme;
    else root.dataset.theme = next;
  };
  if (
    !document.startViewTransition ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    apply();
    return;
  }
  // Cross-fades the old colors into the new (styles in main.css).
  root.classList.add("theme-change");
  const transition = document.startViewTransition(apply);
  void transition.finished.finally(() => root.classList.remove("theme-change"));
}
</script>

<template>
  <form
    class="theme-switcher"
    method="post"
    action="/theme"
    aria-labelledby="theme-switcher-label"
    @submit.prevent="choose"
  >
    <input type="hidden" name="back" :value="route.fullPath" />
    <span id="theme-switcher-label" class="theme-switcher__label">Colors</span>
    <span
      class="theme-switcher__options"
      role="group"
      aria-labelledby="theme-switcher-label"
    >
      <button
        v-for="option in options"
        :key="option.value"
        type="submit"
        name="theme"
        :value="option.value"
        class="theme-switcher__option"
        :aria-pressed="theme === option.value ? 'true' : 'false'"
      >
        {{ option.label }}
      </button>
    </span>
  </form>
</template>

<style scoped>
.theme-switcher {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) 0.75rem;
  align-items: center;
}

.theme-switcher__label {
  font-weight: var(--weight-label);
}

/* A small segmented control: the current pick is a pale yellow segment. */
.theme-switcher__options {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border: var(--border-strong);
  border-radius: var(--radius);
  background: var(--color-paper-muted);
}

.theme-switcher__option {
  min-width: 3.75rem;
  min-height: 1.75rem;
  padding: 0.125rem 0.625rem;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-ink-muted);
  font: inherit;
  font-weight: var(--weight-label);
  cursor: pointer;
}

.theme-switcher__option:hover {
  color: var(--color-ink);
}

.theme-switcher__option[aria-pressed="true"] {
  background: var(--color-highlight-tint);
  color: var(--color-on-highlight-tint);
  font-weight: var(--weight-strong);
}
</style>
