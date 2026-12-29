<script setup lang="ts">
/**
 * The admin area's navigation: a left rail on wide screens and a menu
 * behind a button on phones (issue #144). Every admin page shares it, so an
 * admin can reach any part of the console in one step.
 */
interface AdminNavLink {
  label: string;
  to: string;
  /** Paths beneath which this link is the current section. */
  sections: string[];
}

interface AdminNavGroup {
  label: string;
  links: AdminNavLink[];
}

const groups: AdminNavGroup[] = [
  {
    label: "Work",
    links: [
      { label: "Overview", to: "/admin", sections: [] },
      {
        label: "Activity",
        to: "/admin/activity",
        sections: ["/admin/activity"],
      },
      {
        label: "Schedule",
        to: "/admin/schedule",
        sections: ["/admin/schedule"],
      },
    ],
  },
  {
    label: "Sources",
    links: [
      {
        label: "Sources",
        to: "/admin/sources",
        sections: ["/admin/sources"],
      },
      { label: "Plugins", to: "/admin/plugins", sections: ["/admin/plugins"] },
    ],
  },
  {
    label: "Transcription",
    links: [
      {
        label: "Transcription",
        to: "/admin/transcription",
        sections: ["/admin/transcription"],
      },
      {
        label: "Recording channels",
        to: "/admin/recordings",
        sections: ["/admin/recordings"],
      },
      {
        label: "Recordings backfill",
        to: "/admin/backfill",
        sections: ["/admin/backfill"],
      },
    ],
  },
  {
    label: "Archive and email",
    links: [
      {
        label: "Archive and links",
        to: "/admin/links",
        sections: ["/admin/links"],
      },
      { label: "Email", to: "/admin/email", sections: ["/admin/email"] },
    ],
  },
  {
    label: "Content",
    links: [
      {
        label: "Content",
        to: "/admin/content",
        sections: [
          "/admin/content",
          "/admin/jurisdictions",
          "/admin/bodies",
          "/admin/meetings",
        ],
      },
      {
        label: "Press coverage",
        to: "/admin/press",
        sections: ["/admin/press"],
      },
    ],
  },
  {
    label: "People and review",
    links: [
      { label: "People", to: "/admin/people", sections: ["/admin/people"] },
      { label: "Review", to: "/review", sections: ["/review"] },
    ],
  },
  {
    label: "Settings",
    links: [
      {
        label: "Security",
        to: "/admin/security",
        sections: ["/admin/security", "/admin/device", "/admin/verify"],
      },
      {
        label: "Approvals",
        to: "/admin/approvals",
        sections: ["/admin/approvals"],
      },
      {
        label: "Connected apps",
        to: "/admin/connections",
        sections: ["/admin/connections", "/admin/connect"],
      },
    ],
  },
];

const route = useRoute();
const open = ref(false);

/**
 * Whether a link is the current section.
 * @param link The link.
 * @returns True on its own page or any page beneath its sections.
 */
function current(link: AdminNavLink): boolean {
  if (route.path === link.to) return true;
  return link.sections.some(
    (section) => route.path === section || route.path.startsWith(`${section}/`),
  );
}

// A phone's menu closes once the admin picks a page.
watch(
  () => route.fullPath,
  () => {
    open.value = false;
  },
);
</script>

<template>
  <nav class="admin-nav" aria-label="Admin" data-testid="admin-nav">
    <button
      type="button"
      class="admin-nav__toggle button button--secondary"
      :aria-expanded="open ? 'true' : 'false'"
      aria-controls="admin-nav-groups"
      @click="open = !open"
    >
      Admin menu
    </button>
    <div
      id="admin-nav-groups"
      class="admin-nav__groups"
      :class="{ 'admin-nav__groups--open': open }"
    >
      <div v-for="group in groups" :key="group.label" class="admin-nav__group">
        <p :id="`admin-nav-${group.label}`" class="admin-nav__heading">
          {{ group.label }}
        </p>
        <ul :aria-labelledby="`admin-nav-${group.label}`">
          <li v-for="link in group.links" :key="link.to">
            <NuxtLink
              :to="link.to"
              :aria-current="current(link) ? 'page' : undefined"
              >{{ link.label }}</NuxtLink
            >
          </li>
        </ul>
      </div>
      <form action="/sign-out" method="post">
        <button
          type="submit"
          class="admin-nav__sign-out button button--secondary"
        >
          Sign out
        </button>
      </form>
    </div>
  </nav>
</template>

<style scoped>
.admin-nav {
  font-size: var(--text-sm);
}

/* The button only matters on phones, where the groups fold away. */
.admin-nav__toggle {
  display: none;
}

.admin-nav__group + .admin-nav__group {
  margin-top: var(--space-3);
}

.admin-nav__heading {
  margin: 0 0 var(--space-1);
  color: var(--color-ink-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-strong);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.admin-nav ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.admin-nav li a,
.admin-nav li a:visited {
  display: block;
  padding: 0.375rem var(--space-1);
  border-radius: var(--radius-sm);
  color: var(--color-ink);
  text-decoration: none;
}

.admin-nav li a:hover {
  background: var(--color-hover);
}

.admin-nav li a[aria-current="page"] {
  font-weight: var(--weight-strong);
  box-shadow: inset 3px 0 var(--color-highlight);
}

.admin-nav__sign-out {
  margin-top: var(--space-4);
}

@media (max-width: 56rem) {
  .admin-nav__toggle {
    display: inline-flex;
  }

  .admin-nav__groups {
    display: none;
    margin-top: var(--space-2);
    padding: var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-paper);
  }

  .admin-nav__groups--open {
    display: block;
  }
}
</style>
