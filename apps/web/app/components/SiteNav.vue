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
const { data: groups } = await useFetch("/api/nav", { default: () => [] });

/** The first path segment and the ID after it, such as `bodies` and its ID. */
const place = computed(() => {
  const [, section, id] = route.path.split("/");
  return { section, id };
});

// A meeting belongs to the body that convened it. useRequestFetch carries
// the request through on the server, where a bare $fetch found nothing.
const requestFetch = useRequestFetch();
const { data: meetingBodyId } = await useAsyncData(
  "site-nav-meeting-body",
  async () => {
    if (place.value.section !== "meetings" || !place.value.id) return null;
    const found = await requestFetch(`/api/meetings/${place.value.id}`).catch(
      () => null,
    );
    return found?.bodies[0]?.id ?? null;
  },
  { watch: [place] },
);

/** The body the visitor is looking at, or one of its meetings. */
const currentBodyId = computed(() =>
  place.value.section === "bodies"
    ? place.value.id
    : (meetingBodyId.value ?? undefined),
);

/** The jurisdiction whose group starts open. */
const currentJurisdictionId = computed(() => {
  if (place.value.section === "jurisdictions") return place.value.id;
  return groups.value.find((g) =>
    g.bodies.some((b) => b.id === currentBodyId.value),
  )?.id;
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

    <template v-if="groups.length">
      <p id="site-nav-bodies" class="site-nav__heading site-nav__wide">
        Public bodies
      </p>
      <ul
        class="site-nav__groups site-nav__wide"
        aria-labelledby="site-nav-bodies"
      >
        <li v-for="group in groups" :key="group.id">
          <details
            class="site-nav__group"
            :open="group.id === currentJurisdictionId"
          >
            <summary class="site-nav__summary">{{ group.name }}</summary>
            <ul class="site-nav__bodies">
              <li>
                <NuxtLink
                  :to="group.path"
                  class="site-nav__body site-nav__body--muted"
                  >Jurisdiction overview</NuxtLink
                >
              </li>
              <li v-for="body in group.bodies" :key="body.id">
                <NuxtLink
                  :to="body.path"
                  class="site-nav__body"
                  :class="{
                    'site-nav__body--current': body.id === currentBodyId,
                  }"
                  >{{ body.name }}</NuxtLink
                >
                <ul
                  v-if="body.id === currentBodyId"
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
                    <a
                      :href="`${body.path}#email-updates`"
                      class="site-nav__page"
                      >Email updates</a
                    >
                  </li>
                </ul>
              </li>
            </ul>
          </details>
        </li>
      </ul>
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
.site-nav__groups,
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
.site-nav__body:hover,
.site-nav__page:hover,
.site-nav__summary:hover {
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

  /* Jurisdiction groups fold open; the current one starts open. */
  .site-nav__summary {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    min-height: 2.75rem;
    padding: 0.375rem 0.75rem;
    border-radius: var(--radius-sm);
    font-size: var(--text-sm);
    font-weight: 600;
    line-height: 1.3;
    list-style: none;
    cursor: pointer;
  }

  .site-nav__summary::-webkit-details-marker {
    display: none;
  }

  /* Chevron drawn in CSS: right when closed, down when open. */
  .site-nav__summary::before {
    content: "";
    flex: none;
    width: 0.4em;
    height: 0.4em;
    border-top: 2px solid var(--color-ink-muted);
    border-right: 2px solid var(--color-ink-muted);
    transform: rotate(45deg);
  }

  .site-nav__group[open] > .site-nav__summary::before {
    transform: rotate(135deg);
  }

  .site-nav__bodies {
    margin: 0 0 var(--space-1) 1.125rem;
    padding-left: 0.5rem;
    border-left: 1px solid var(--color-border);
  }

  .site-nav__body,
  .site-nav__body:visited,
  .site-nav__page,
  .site-nav__page:visited {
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

  .site-nav__body--muted,
  .site-nav__body--muted:visited {
    color: var(--color-ink-muted);
  }

  .site-nav__body--current,
  .site-nav__body--current:visited {
    color: var(--color-link-hover);
    font-weight: 700;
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
