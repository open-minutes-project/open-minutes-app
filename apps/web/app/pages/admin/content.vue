<script setup lang="ts">
const { data: counts } = await useFetch("/api/admin/content");

useHead({
  title: "Content",
  meta: [{ name: "robots", content: "noindex" }],
});

const locale = useLocale();

/** Each kind of content, with where to see and change it. */
const sections = computed(() => {
  const c = counts.value;
  if (!c) return [];
  return [
    {
      key: "places",
      label: "Places",
      count: c.places,
      text: "Each place's page lists its bodies, and has an Edit link for admins.",
      links: [
        { label: "See places", to: "/find?show=places" },
        { label: "Add a place", to: "/admin/jurisdictions/new" },
      ],
    },
    {
      key: "bodies",
      label: "Bodies",
      count: c.bodies,
      text: "Boards, councils and committees. Edit one from its page.",
      links: [{ label: "See bodies", to: "/find?show=bodies" }],
    },
    {
      key: "meetings",
      label: "Meetings",
      count: c.meetings,
      text: "Imported from sources, or added by hand. Edit one from its page.",
      links: [
        { label: "Search meetings", to: "/search" },
        { label: "See sources", to: "/admin/sources" },
      ],
    },
    {
      key: "people",
      label: "People",
      count: c.people,
      text: "Officials and staff named in meetings.",
      links: [{ label: "Manage people", to: "/admin/people" }],
    },
    {
      key: "press",
      label: "Press coverage",
      count: c.press,
      text: "News articles about meetings.",
      links: [{ label: "Manage press coverage", to: "/admin/press" }],
    },
  ];
});
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Content' }]"
  />
  <PageHeading title="Content">
    <p>
      What the site holds. Source plugins live under
      <NuxtLink to="/admin/plugins">Plugins</NuxtLink>.
    </p>
  </PageHeading>

  <div v-if="counts" class="stat-grid" data-testid="content-counts">
    <section
      v-for="section in sections"
      :key="section.key"
      :aria-labelledby="`content-${section.key}`"
      class="content-section"
    >
      <h2 :id="`content-${section.key}`">
        {{ section.label }}:
        {{ section.count.toLocaleString(locale) }}
      </h2>
      <p>{{ section.text }}</p>
      <ul class="content-links">
        <li v-for="link in section.links" :key="link.to">
          <NuxtLink :to="link.to">{{ link.label }}</NuxtLink>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  gap: var(--space-3);
}

.content-section {
  padding: var(--space-2) var(--space-3);
  border: var(--border-strong);
  border-radius: var(--radius-lg);
}

.content-section h2 {
  margin-top: 0;
  font-size: var(--text-lg);
}

.content-links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  padding-left: 0;
  list-style: none;
}
</style>
