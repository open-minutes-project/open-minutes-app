<script setup lang="ts">
const { data: site } = await useFetch("/api/site");
const siteName = computed(() => site.value?.name ?? "Open Minutes Project");
const route = useRoute();
const { viewer, can } = useViewer();

const links = computed(() => [
  { label: "Places", to: "/jurisdictions", sections: ["/jurisdictions"] },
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
    : { label: "Your account", to: "/account", sections: ["/account"] },
]);

/**
 * Whether the visitor is in this link's part of the site.
 * @param sections Paths the link covers.
 * @returns True on any page beneath them.
 */
function current(sections: string[]): boolean {
  return sections.some((s) => route.path.startsWith(s));
}
</script>

<template>
  <header class="site-header on-highlight">
    <div class="site-header__inner">
      <div class="site-header__row">
        <NuxtLink to="/" class="site-header__name">
          <svg
            class="site-header__mark"
            viewBox="0 0 24 24"
            aria-hidden="true"
            focusable="false"
          >
            <rect width="24" height="24" fill="currentColor" />
            <path
              d="M6 8h12M6 12h12M6 16h7"
              stroke="#ffd52e"
              stroke-width="2.25"
            />
          </svg>
          {{ siteName }}
        </NuxtLink>
        <nav
          class="site-header__nav"
          :class="{ 'site-header__nav--many': links.length > 3 }"
          aria-label="Main"
        >
          <NuxtLink
            v-for="link in links"
            :key="link.to"
            :to="link.to"
            :aria-current="current(link.sections) ? 'page' : undefined"
            >{{ link.label }}</NuxtLink
          >
        </nav>
      </div>
      <ScopedSearch />
    </div>
  </header>
</template>

<style scoped>
/* The highlighter band: the site's name, its two sections, and search. */
.site-header {
  border-bottom: var(--border-heavy);
  background: var(--color-highlight);
  color: var(--color-ink);
}

.site-header__inner {
  max-width: var(--page-width);
  margin-inline: auto;
  padding: var(--space-2) var(--page-gutter) var(--space-3);
}

.site-header__row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-2);
}

.site-header__name,
.site-header__name:visited {
  display: inline-flex;
  gap: 0.625rem;
  align-items: center;
  color: var(--color-ink);
  font-size: var(--text-lg);
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1.2;
  text-decoration: none;
}

.site-header__name:hover {
  background: none;
  text-decoration: underline;
}

.site-header__mark {
  flex: none;
  width: 1.75rem;
  height: 1.75rem;
}

.site-header__nav {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
}

.site-header__nav a,
.site-header__nav a:visited {
  color: var(--color-ink);
  font-weight: 700;
}

.site-header__nav a:hover {
  background: var(--color-paper);
}

.site-header__nav a[aria-current="page"] {
  text-decoration-thickness: max(4px, 0.25rem);
}

/* Phones: name and links share one line, so the band stays short. */
@media (max-width: 40rem) {
  .site-header__inner {
    padding-block: 0.75rem var(--space-2);
  }

  .site-header__row {
    flex-wrap: nowrap;
    margin-bottom: 0.75rem;
  }

  .site-header__name,
  .site-header__name:visited {
    gap: 0.5rem;
    font-size: var(--text-base);
  }

  .site-header__mark {
    width: 1.5rem;
    height: 1.5rem;
  }

  /*
   * Visitors' three links ("Sign in" or "Your account" last) fit beside the
   * name; an admin's extra links wrap under them rather than off the screen.
   */
  .site-header__nav {
    flex-wrap: nowrap;
    gap: 0.25rem 0.75rem;
    justify-content: flex-end;
    font-size: var(--text-sm);
    white-space: nowrap;
  }

  .site-header__nav--many {
    flex-wrap: wrap;
  }
}
</style>
