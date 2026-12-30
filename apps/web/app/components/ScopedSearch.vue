<script setup lang="ts">
import type { SearchFilter } from "~/composables/useSearchFilters";

const { filters: tokens, onSearchPage, param } = await useSearchFilters();

const query = computed(() => (onSearchPage.value ? param("q") : ""));
const sort = computed(() => (onSearchPage.value ? param("sort") : ""));

/** Names of the filters the visitor has unticked on this page. */
const off = ref<string[]>([]);
const menu = useTemplateRef("menu");
const route = useRoute();
watch(
  () => route.fullPath,
  () => {
    off.value = [];
    if (menu.value) menu.value.open = false;
  },
);

/** What the closed control says the search is limited to. */
const scope = computed(() => {
  const on = tokens.value.filter((t) => !off.value.includes(t.name));
  if (on.length === 0) return "Whole site";
  if (onSearchPage.value) {
    return on.length === 1 ? "1 filter" : `${on.length} filters`;
  }
  if (on.some((t) => t.name === "meeting")) return "This meeting";
  return on[0]!.name === "body" ? "This body" : "This place";
});

/**
 * A filter in the menu, as a name and the detail that tells it apart.
 * @param token The filter.
 * @returns Such as "City Council" and "City of Portland".
 */
function describe(token: SearchFilter): { name: string; detail?: string } {
  if (token.kind === "in") return { name: token.label, detail: token.place };
  if (token.name === "meeting") {
    const name = onSearchPage.value ? "One meeting" : "This meeting";
    return { name, detail: token.label };
  }
  const name = `${token.kind} ${token.label}`;
  return { name: name.charAt(0).toUpperCase() + name.slice(1) };
}

const hint = computed(() => {
  const which = ["", "it", "both"][tokens.value.length] ?? "all";
  return `Untick ${which} to search the whole site.`;
});

/**
 * Notes a filter being ticked or unticked, for the control's label.
 * @param name The filter's name.
 * @param event The change.
 */
function toggle(name: string, event: Event): void {
  const ticked = (event.target as HTMLInputElement).checked;
  off.value = off.value.filter((n) => n !== name);
  if (!ticked) off.value.push(name);
}

/** Closes the menu and goes back to the control that opened it. */
function escape(): void {
  if (!menu.value?.open) return;
  menu.value.open = false;
  menu.value.querySelector("summary")?.focus();
}

/**
 * Closes the menu when the visitor turns to something else.
 * @param event A press or a focus move anywhere on the page.
 */
function leave(event: Event): void {
  const inside = menu.value?.contains(event.target as Node);
  if (menu.value?.open && !inside) menu.value.open = false;
}
onMounted(() => {
  document.addEventListener("pointerdown", leave);
  document.addEventListener("focusin", leave);
});
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", leave);
  document.removeEventListener("focusin", leave);
});
</script>

<template>
  <!--
    A plain GET form: ticked filters are sent, even while the menu is closed,
    and unticked ones are not.
  -->
  <form
    class="scoped-search"
    action="/search"
    method="get"
    role="search"
    aria-label="Meeting records"
  >
    <div class="scoped-search__bar">
      <svg
        class="scoped-search__icon"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-3.5-3.5" />
      </svg>
      <details
        v-if="tokens.length"
        ref="menu"
        class="scoped-search__scope"
        @keydown.esc="escape"
      >
        <summary>
          <span class="visually-hidden">Searching: </span>{{ scope }}
          <svg
            class="scoped-search__chevron"
            viewBox="0 0 24 24"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </summary>
        <fieldset class="scoped-search__menu">
          <legend>Search only in</legend>
          <label
            v-for="token in tokens"
            :key="`${token.name}-${token.value}`"
            class="scoped-search__choice"
          >
            <input
              type="checkbox"
              :name="token.name"
              :value="token.value"
              :checked="!off.includes(token.name)"
              @change="toggle(token.name, $event)"
            />
            <span
              >{{ describe(token).name
              }}<span
                v-if="describe(token).detail"
                class="scoped-search__detail"
                ><span class="visually-hidden">, </span
                >{{ describe(token).detail }}</span
              ></span
            >
          </label>
          <p>{{ hint }}</p>
        </fieldset>
      </details>
      <label for="site-search" class="visually-hidden">Search for</label>
      <input
        id="site-search"
        class="scoped-search__input"
        name="q"
        type="search"
        :value="query"
        :placeholder="
          tokens.length > 0 ? 'Search here' : 'Search agendas and minutes'
        "
        maxlength="200"
      />
      <input v-if="sort" type="hidden" name="sort" :value="sort" />
      <button type="submit" class="button scoped-search__go">
        <span class="scoped-search__go-text">Search</span>
        <svg
          class="scoped-search__icon scoped-search__go-icon"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
      </button>
    </div>
  </form>
</template>

<style scoped>
/*
 * The search bar carries the page's place as filters, so searching from a
 * meeting searches that meeting, and unticking widens the search.
 */
.scoped-search {
  position: relative;
  width: 100%;
}

.scoped-search__bar {
  display: flex;
  gap: 0.375rem;
  align-items: center;
  min-height: 2.5rem;
  padding: 0.25rem 0.25rem 0.25rem 0.75rem;
  border: var(--border-control);
  border-radius: var(--radius-lg);
  background: var(--color-paper-muted);
}

.scoped-search__bar:focus-within {
  border-color: var(--color-ink-muted);
  background: var(--color-paper);
}

.scoped-search__icon {
  flex: none;
  width: 1rem;
  height: 1rem;
  color: var(--color-ink-muted);
  fill: none;
  stroke: currentcolor;
  stroke-linecap: round;
  stroke-width: 2;
}

.scoped-search__scope {
  flex: none;
}

/* A pale yellow chip, since it narrows what's searched. */
.scoped-search__scope summary {
  display: flex;
  gap: 0.25rem;
  align-items: center;
  min-height: 1.75rem;
  padding: 0 0.375rem 0 0.5rem;
  border-radius: var(--radius);
  background: var(--color-highlight-tint);
  color: var(--color-on-highlight-tint);
  font-size: var(--text-sm);
  font-weight: var(--weight-strong);
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  list-style: none;
}

.scoped-search__scope summary::-webkit-details-marker {
  display: none;
}

.scoped-search__chevron {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentcolor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

.scoped-search__scope[open] .scoped-search__chevron {
  rotate: 180deg;
}

/* Opens over the page, so the header keeps its height. */
.scoped-search__menu {
  position: absolute;
  top: calc(100% + 0.375rem);
  left: 0;
  z-index: 5;
  display: grid;
  gap: var(--space-1);
  width: min(24rem, 100%);
  margin: 0;
  padding: var(--space-2);
  border: var(--border-control);
  border-radius: var(--radius-lg);
  background: var(--color-paper);
  font-size: var(--text-sm);
}

/* Floated, or it would sit on the menu's border. */
.scoped-search__menu legend {
  float: left;
  padding: 0;
  font-weight: var(--weight-strong);
}

.scoped-search__choice {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  padding-block: 0.25rem;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.scoped-search__choice input {
  flex: none;
  width: 1rem;
  height: 1rem;
  margin: 0.1875rem 0 0;
  accent-color: var(--color-ink);
}

.scoped-search__detail {
  display: block;
  color: var(--color-ink-muted);
}

.scoped-search__menu p {
  margin: 0;
  color: var(--color-ink-muted);
}

.scoped-search__input {
  flex: 1 1 7rem;
  min-width: 7rem;
  min-height: 2rem;
  padding: 0 0.25rem;
  border: 0;
  border-radius: 0;
  background: transparent;
}

/* The whole bar shows the field's focus ring. */
.scoped-search__input:focus-visible {
  outline: 0;
  box-shadow: none;
}

.scoped-search__bar:has(.scoped-search__input:focus-visible) {
  outline: 2px solid var(--color-focus-text);
  box-shadow: 0 0 0 5px var(--color-focus);
}

.scoped-search__input:placeholder-shown {
  text-overflow: ellipsis;
}

.scoped-search__input::placeholder {
  color: var(--color-ink-muted);
  opacity: 1;
}

.scoped-search__go {
  flex: none;
  min-height: 2rem;
  padding-inline: 0.75rem;
}

.scoped-search__go-icon {
  display: none;
  color: inherit;
}

/* Phones: room for the field beside the control. */
@media (max-width: 40rem) {
  .scoped-search__bar {
    padding-left: 0.375rem;
  }

  .scoped-search__icon {
    display: none;
  }

  .scoped-search__input {
    flex-basis: 4rem;
    min-width: 4rem;
  }
}

/* The narrowest phones: an icon on the button leaves room for the hint. */
@media (max-width: 23rem) {
  .scoped-search__bar {
    gap: 0.25rem;
  }

  .scoped-search__input {
    padding: 0;
  }

  .scoped-search__go {
    width: 2rem;
    padding-inline: 0;
  }

  .scoped-search__go-text {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .scoped-search__go-icon {
    display: block;
  }
}
</style>
