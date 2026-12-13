<script setup lang="ts">
/** One sidebar entry, current when the path starts with any of `sections`. */
interface NavItem {
  label: string;
  to: string;
  sections: string[];
}

const items: NavItem[] = [
  { label: "Overview", to: "/", sections: [] },
  {
    label: "Jurisdictions",
    to: "/jurisdictions",
    sections: ["/jurisdictions", "/bodies", "/meetings", "/people"],
  },
  { label: "Search", to: "/search", sections: ["/search"] },
];

const route = useRoute();

/**
 * Whether the visitor is in this item's part of the site.
 * @param item The entry.
 * @returns True on the item's page or any page beneath it.
 */
function inSection(item: NavItem): boolean {
  return item.to === "/"
    ? route.path === "/"
    : item.sections.some((s) => route.path.startsWith(s));
}
</script>

<template>
  <nav class="site-nav" aria-label="Main">
    <p class="site-nav__heading" aria-hidden="true">Browse</p>
    <ul class="site-nav__list">
      <li v-for="item in items" :key="item.to">
        <NuxtLink
          :to="item.to"
          class="site-nav__link"
          :class="{ 'site-nav__link--current': inSection(item) }"
          >{{ item.label }}</NuxtLink
        >
      </li>
    </ul>
  </nav>
</template>

<style scoped>
/* Narrow screens: a row of links under the top bar. */
.site-nav {
  padding: var(--space-1) var(--page-gutter);
  border-bottom: 1px solid var(--color-border);
  background: var(--color-paper);
}

.site-nav__heading {
  display: none;
}

.site-nav__list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  max-width: none;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* 44px tall targets; the current page is marked by more than color. */
.site-nav__link,
.site-nav__link:visited {
  display: flex;
  align-items: center;
  min-height: 2.75rem;
  padding: 0 0.75rem;
  border-radius: var(--radius-sm);
  color: var(--color-ink);
  font-size: var(--text-sm);
  font-weight: 600;
  text-decoration: none;
}

.site-nav__link:hover {
  background: var(--color-canvas);
  color: var(--color-ink);
  text-decoration: underline;
  text-decoration-thickness: 2px;
}

.site-nav__link--current,
.site-nav__link--current:visited,
.site-nav__link--current:hover {
  background: var(--color-brand-tint);
  box-shadow: inset 0 -3px var(--color-brand);
  color: var(--color-link-hover);
  font-weight: 700;
}

.site-nav__link:focus-visible {
  color: var(--color-focus-text);
}

@media (forced-colors: active) {
  .site-nav__link--current {
    outline: 2px solid LinkText;
  }
}

/* Wide screens: a sidebar beside the content. */
@media (min-width: 64rem) {
  .site-nav {
    position: sticky;
    top: 0;
    align-self: start;
    min-height: calc(100vh - var(--top-bar-height));
    padding: var(--space-3) var(--space-2);
    border-bottom: 0;
    background: none;
  }

  .site-nav__heading {
    display: block;
    margin: 0 0 var(--space-1);
    padding-inline: 0.75rem;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .site-nav__list {
    flex-direction: column;
  }

  .site-nav__link--current,
  .site-nav__link--current:visited,
  .site-nav__link--current:hover {
    box-shadow: inset 3px 0 var(--color-brand);
  }
}
</style>
