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
 * Applies the pressed button's theme without a page load.
 * @param event The form's submit event.
 */
function choose(event: SubmitEvent): void {
  const button = event.submitter;
  if (button instanceof HTMLButtonElement) {
    theme.value = parseTheme(button.value);
  }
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
  gap: var(--space-1) var(--space-2);
  align-items: center;
}

.theme-switcher__label {
  font-weight: 700;
}

.theme-switcher__options {
  display: inline-flex;
  border: var(--border-strong);
}

.theme-switcher__option {
  min-width: 4.5rem;
  min-height: 2.5rem;
  padding: 0.25rem var(--space-2);
  border: 0;
  border-radius: 0;
  background: var(--color-paper);
  color: var(--color-ink);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.theme-switcher__option + .theme-switcher__option {
  border-left: var(--border-strong);
}

.theme-switcher__option:hover {
  background: var(--color-highlight-tint);
}

/* The current pick is highlighted, like the current place. */
.theme-switcher__option[aria-pressed="true"] {
  background: var(--color-highlight);
  color: var(--color-on-highlight);
}
</style>
