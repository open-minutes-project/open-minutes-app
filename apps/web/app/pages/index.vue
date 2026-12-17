<script setup lang="ts">
const { data: site } = await useFetch("/api/site");

useHead({ title: () => site.value?.name ?? "Open Minutes Project" });

// Lets search engines offer a search box for the site.
const { siteUrl } = useRuntimeConfig().public;
useStructuredData(() => ({
  "@type": "WebSite",
  name: site.value?.name ?? "Open Minutes Project",
  url: `${siteUrl}/`,
  potentialAction: {
    "@type": "SearchAction",
    target: `${siteUrl}/search?q={search_term_string}`,
    "query-input": "required name=search_term_string",
  },
}));

/** Searches that show what the records hold. */
const examples = [
  "budget",
  "data center",
  "urban growth boundary",
  "sewer easement",
  "public hearing",
];

const tasks = [
  {
    to: "/bodies",
    title: "Browse public bodies",
    text: "City councils, county boards, school boards and commissions, with the meetings and records found for each.",
  },
  {
    to: "/search",
    title: "Search the records",
    text: "Find a topic, a place or a name across agendas, minutes, agenda packets and transcripts.",
  },
];
</script>

<template>
  <section class="hero" aria-labelledby="home-title">
    <p
      class="hero__name"
      data-testid="site-name"
      :data-from-db="site?.name ? 'true' : undefined"
    >
      {{ site?.name ?? "Open Minutes Project" }}
    </p>
    <h1 id="home-title" class="hero__title">What did they decide?</h1>
    <p class="hero__lede">
      Search what city councils, county boards, school boards and districts said
      and decided, straight from their agendas, minutes and meeting transcripts.
      Every record links to its original source.
    </p>
  </section>

  <section aria-labelledby="examples-title">
    <h2 id="examples-title" class="section-title">Try a search</h2>
    <ul class="examples">
      <li v-for="q in examples" :key="q">
        <NuxtLink :to="{ path: '/search', query: { q } }" class="example">{{
          q
        }}</NuxtLink>
      </li>
    </ul>
  </section>

  <ul class="tasks">
    <li v-for="task in tasks" :key="task.to" class="task">
      <h2 class="task__title">
        <NuxtLink :to="task.to" class="task__link">{{ task.title }}</NuxtLink>
      </h2>
      <p class="task__text">{{ task.text }}</p>
    </li>
  </ul>
</template>

<style scoped>
.hero {
  max-width: 42rem;
  margin-bottom: var(--space-5);
  padding-top: var(--space-2);
}

.hero__name {
  margin-bottom: var(--space-1);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  font-weight: var(--weight-label);
}

/* The page's one large heading, still calm. */
.hero__title {
  margin-bottom: var(--space-2);
  font-size: clamp(1.75rem, 4vw, 2.25rem);
  line-height: 1.15;
  letter-spacing: -0.02em;
}

.hero__lede {
  max-width: 38em;
  color: var(--color-ink-muted);
  font-size: 1rem;
  line-height: 1.6;
}

.section-title {
  margin: 0 0 0.75rem;
  font-size: var(--text-base);
}

.examples {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  max-width: none;
  margin-bottom: var(--space-5);
  padding: 0;
  list-style: none;
}

.example,
.example:visited {
  display: inline-flex;
  align-items: center;
  min-height: 2rem;
  padding: 0 0.75rem;
  border: var(--border-strong);
  border-radius: 999px;
  background: var(--color-paper-muted);
  color: var(--color-ink);
  font-size: var(--text-sm);
  text-decoration: none;
}

.example:hover {
  border-color: var(--color-highlight);
  background: var(--color-highlight-tint);
  color: var(--color-on-highlight-tint);
}

.tasks {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: var(--space-2);
  max-width: none;
  margin-bottom: var(--space-4);
  padding: 0;
  list-style: none;
}

.task {
  position: relative;
  padding: var(--space-2) 1.25rem;
  border: var(--border-strong);
  border-radius: var(--radius-lg);
}

.task__title {
  margin: 0 0 0.25rem;
  font-size: var(--text-base);
}

.task__link,
.task__link:visited {
  color: var(--color-ink);
  text-decoration: none;
}

/* The whole block is clickable; the link text stays the accessible name. */
.task__link::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: var(--radius-lg);
}

.task:hover {
  border-color: var(--color-control);
  background: var(--color-paper-muted);
}

.task__text {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}
</style>
