<script setup lang="ts">
const { data: site } = await useFetch("/api/site");
const siteName = computed(() => site.value?.name ?? "Open Minutes Project");
const route = useRoute();
const { viewer, can } = useViewer();

const links = computed(() => [
  {
    label: "Find",
    to: "/find",
    sections: ["/find", "/jurisdictions", "/bodies", "/request-tracking"],
  },
  { label: "Search", to: "/search", sections: ["/search"] },
  ...(can("review")
    ? [
        {
          label:
            viewer.value.pendingReviews > 0
              ? `Review (${viewer.value.pendingReviews})`
              : "Review",
          to: "/review",
          sections: ["/review"],
        },
        { label: "Admin", to: "/admin", sections: ["/admin"] },
      ]
    : []),
  viewer.value.role === "public"
    ? { label: "Sign in", to: "/sign-in", sections: ["/sign-in"] }
    : {
        label: "Your account",
        to: "/account",
        sections: ["/account", "/favorites", "/saved", "/searches"],
      },
]);

/**
 * Whether the visitor is in this link's part of the site.
 * @param sections Paths the link covers.
 * @returns True on any page beneath them.
 */
function current(sections: string[]): boolean {
  return sections.some(
    (s) => route.path === s || route.path.startsWith(`${s}/`),
  );
}
</script>

<template>
  <header class="site-header">
    <div class="site-header__inner">
      <NuxtLink
        to="/"
        class="site-header__name"
        data-testid="site-name"
        :data-from-db="site?.name ? 'true' : undefined"
      >
        <svg
          class="site-header__mark"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <rect width="24" height="24" rx="5" class="site-header__mark-bg" />
          <path
            d="M7 8.5h10M7 12h10M7 15.5h6"
            class="site-header__mark-lines"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
        {{ siteName }}
      </NuxtLink>
      <ScopedSearch class="site-header__search" />
      <nav class="site-header__nav" aria-label="Main">
        <NuxtLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          :aria-current="current(link.sections) ? 'page' : undefined"
          >{{ link.label }}</NuxtLink
        >
      </nav>
    </div>
  </header>
</template>

<style scoped>
/*
 * One quiet row: the site's mark and name, the search bar, and the main
 * links. The yellow is only the mark and the current link's underline.
 */
.site-header {
  border-bottom: 1px solid var(--color-border);
  background: var(--color-canvas);
  color: var(--color-ink);
}

.site-header__inner {
  display: grid;
  grid-template-areas: "name search nav";
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: var(--space-1) var(--space-4);
  align-items: center;
  max-width: var(--page-width);
  margin-inline: auto;
  padding: 0.75rem var(--page-gutter);
}

.site-header__name,
.site-header__name:visited {
  display: inline-flex;
  grid-area: name;
  gap: 0.5rem;
  align-items: center;
  justify-self: start;
  color: var(--color-ink);
  font-size: var(--text-base);
  font-weight: var(--weight-strong);
  letter-spacing: -0.01em;
  line-height: 1.2;
  text-decoration: none;
}

.site-header__name:hover {
  text-decoration: underline;
}

.site-header__mark {
  flex: none;
  width: 1.375rem;
  height: 1.375rem;
}

.site-header__mark-bg {
  fill: var(--color-highlight);
}

.site-header__mark-lines {
  stroke: var(--color-on-highlight);
}

.site-header__search {
  grid-area: search;
  max-width: 48rem;
}

.site-header__nav {
  display: flex;
  grid-area: nav;
  flex-wrap: wrap;
  gap: var(--space-1) 1.25rem;
  justify-content: flex-end;
  font-size: var(--text-sm);
}

.site-header__nav a,
.site-header__nav a:visited {
  padding-block: 0.375rem;
  color: var(--color-ink-muted);
  font-weight: var(--weight-label);
  text-decoration: none;
}

.site-header__nav a:hover {
  color: var(--color-ink);
}

.site-header__nav a[aria-current="page"] {
  color: var(--color-ink);
  font-weight: var(--weight-strong);
  box-shadow: inset 0 -2px var(--color-highlight);
}

/* Narrower: name and links on one line, search under them. */
@media (max-width: 56rem) {
  .site-header__inner {
    grid-template-areas:
      "name nav"
      "search search";
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.5rem var(--space-2);
  }

  .site-header__search {
    max-width: none;
  }
}

/*
 * Phones: tighter, so all of it fits in two rows. Links that don't fit beside
 * the name move together to a row of their own.
 */
@media (max-width: 40rem) {
  .site-header__inner {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem var(--space-1);
  }

  .site-header__name {
    margin-right: auto;
  }

  .site-header__nav {
    gap: 0 0.75rem;
    justify-content: flex-start;
    white-space: nowrap;
  }

  .site-header__search {
    order: 1;
    flex-basis: 100%;
  }
}

/* The narrowest phones, so 360px still takes two rows. */
@media (max-width: 23rem) {
  .site-header__name,
  .site-header__name:visited {
    gap: 0.375rem;
    font-size: 0.9375rem;
  }

  .site-header__nav {
    column-gap: 0.5rem;
  }
}
</style>
