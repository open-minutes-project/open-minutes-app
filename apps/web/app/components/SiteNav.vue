<script setup lang="ts">
/** One top-level entry, current when the path starts with any of `sections`. */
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

/** Path sections that name a record the sidebar can place. */
const placeKinds: Record<string, "jurisdiction" | "body" | "meeting"> = {
  jurisdictions: "jurisdiction",
  bodies: "body",
  meetings: "meeting",
};

/** The record in the URL, such as a body and its ID. */
const place = computed(() => {
  const [, section = "", id] = route.path.split("/");
  const kind = placeKinds[section];
  return kind && id ? { kind, id } : null;
});

// Only the current jurisdiction and a few of its bodies: the site may hold
// thousands, so the full list lives on the jurisdiction pages instead.
const { data: nav } = await useFetch("/api/nav", {
  query: computed(() => place.value ?? {}),
  immediate: true,
});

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
    <p id="site-nav-browse" class="site-nav__heading">Browse</p>
    <ul class="site-nav__list" aria-labelledby="site-nav-browse">
      <li v-for="item in items" :key="item.to">
        <NuxtLink
          :to="item.to"
          class="site-nav__link"
          :class="{ 'site-nav__link--current': inSection(item) }"
          >{{ item.label }}</NuxtLink
        >
      </li>
    </ul>

    <template v-if="place && nav">
      <p id="site-nav-context" class="site-nav__heading site-nav__wide">
        Jurisdiction
      </p>
      <div class="site-nav__context site-nav__wide">
        <NuxtLink :to="nav.jurisdiction.path" class="site-nav__jurisdiction">{{
          nav.jurisdiction.name
        }}</NuxtLink>
        <ul class="site-nav__bodies" aria-labelledby="site-nav-context">
          <li v-for="body in nav.bodies" :key="body.id">
            <NuxtLink
              :to="body.path"
              class="site-nav__body"
              :class="{ 'site-nav__body--current': body.id === nav.bodyId }"
              >{{ body.name }}</NuxtLink
            >
            <ul
              v-if="body.id === nav.bodyId"
              class="site-nav__pages"
              :aria-label="`${body.name} pages`"
            >
              <li>
                <NuxtLink
                  :to="`/bodies/${body.id}/coverage`"
                  class="site-nav__page"
                  >Record coverage</NuxtLink
                >
              </li>
              <li>
                <!-- A plain link: an in-page anchor isn't a separate page. -->
                <a :href="`${body.path}#email-updates`" class="site-nav__page"
                  >Email updates</a
                >
              </li>
            </ul>
          </li>
        </ul>
        <NuxtLink
          v-if="nav.total > nav.bodies.length"
          :to="nav.jurisdiction.path"
          class="site-nav__more"
          >All {{ nav.total }} bodies<span class="visually-hidden">
            in {{ nav.jurisdiction.name }}</span
          ></NuxtLink
        >
      </div>
    </template>
  </nav>
</template>

<style scoped>
/* Narrow screens: a row of the top-level links under the top bar. */
.site-nav {
  padding: var(--space-1) var(--page-gutter);
  border-bottom: 1px solid var(--color-border);
  background: var(--color-paper);
}

.site-nav__heading {
  display: none;
}

.site-nav__wide {
  display: none;
}

.site-nav__list,
.site-nav__bodies,
.site-nav__pages {
  max-width: none;
  margin: 0;
  padding: 0;
  list-style: none;
}

.site-nav__list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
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

.site-nav__link:hover,
.site-nav__jurisdiction:hover,
.site-nav__body:hover,
.site-nav__page:hover,
.site-nav__more:hover {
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

.site-nav a:focus-visible {
  color: var(--color-focus-text);
}

/* Wide screens: a sidebar beside the content, scrolling on its own. */
@media (min-width: 64rem) {
  .site-nav {
    position: sticky;
    top: 0;
    align-self: start;
    max-height: 100vh;
    overflow-y: auto;
    padding: var(--space-3) var(--space-2) var(--space-4);
    border-bottom: 0;
    background: none;
  }

  .site-nav__heading {
    display: block;
    margin: 0 0 0.25rem;
    padding-inline: 0.75rem;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .site-nav__heading + * + .site-nav__heading,
  .site-nav__list + .site-nav__heading {
    margin-top: var(--space-3);
  }

  .site-nav__wide {
    display: block;
  }

  .site-nav__list {
    flex-direction: column;
    gap: 0.125rem;
  }

  .site-nav__link--current,
  .site-nav__link--current:visited,
  .site-nav__link--current:hover {
    box-shadow: inset 3px 0 var(--color-brand);
  }

  /* The current jurisdiction, then a short list of its bodies. */
  .site-nav__jurisdiction,
  .site-nav__jurisdiction:visited {
    display: flex;
    align-items: center;
    min-height: 2.75rem;
    padding: 0.375rem 0.75rem;
    border-radius: var(--radius-sm);
    color: var(--color-ink);
    font-size: var(--text-sm);
    font-weight: 700;
    line-height: 1.3;
    text-decoration: none;
  }

  .site-nav__bodies {
    margin: 0 0 0 1.125rem;
    padding-left: 0.5rem;
    border-left: 1px solid var(--color-border);
  }

  .site-nav__body,
  .site-nav__body:visited,
  .site-nav__page,
  .site-nav__page:visited,
  .site-nav__more,
  .site-nav__more:visited {
    display: flex;
    align-items: center;
    min-height: 2.5rem;
    padding: 0.375rem 0.75rem;
    border-radius: var(--radius-sm);
    color: var(--color-ink);
    font-size: var(--text-sm);
    line-height: 1.3;
    text-decoration: none;
  }

  .site-nav__body--current,
  .site-nav__body--current:visited {
    color: var(--color-link-hover);
    font-weight: 700;
  }

  .site-nav__more,
  .site-nav__more:visited {
    margin-left: 1.125rem;
    color: var(--color-link);
    text-decoration: underline;
  }

  /* The current body's own pages, indented beneath it. */
  .site-nav__pages {
    margin-left: 0.75rem;
    padding-left: 0.5rem;
    border-left: 2px solid var(--color-brand);
  }

  .site-nav__page,
  .site-nav__page:visited {
    min-height: 2.25rem;
    color: var(--color-ink-muted);
  }

  /* NuxtLink marks the exact page with aria-current. */
  .site-nav a[aria-current="page"],
  .site-nav a[aria-current="page"]:visited {
    background: var(--color-brand-tint);
    color: var(--color-link-hover);
    font-weight: 700;
  }
}

@media (forced-colors: active) {
  .site-nav__link--current,
  .site-nav a[aria-current="page"] {
    outline: 2px solid LinkText;
  }
}
</style>
