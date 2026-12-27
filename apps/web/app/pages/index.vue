<script setup lang="ts">
const { data: site } = await useFetch("/api/site");

useHead({ title: () => site.value?.name ?? "Open Minutes Project" });
const description =
  "Find a local government or school district, check meeting coverage and search agendas, minutes and transcripts.";
useSeoMeta({ description, ogDescription: description });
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

const examples = ["budget", "data center", "public hearing"];
</script>

<template>
  <section class="hero" aria-labelledby="home-title">
    <div>
      <p
        class="hero__name"
        data-testid="site-name"
        :data-from-db="site?.name ? 'true' : undefined"
      >
        {{ site?.name ?? "Open Minutes Project" }}
      </p>
      <h1 id="home-title">What did they decide?</h1>
      <p class="hero__lede">
        Read what happened at your local public meetings. Follow a council or
        school board, search the minutes and check the original records.
      </p>
    </div>
    <CivicIllustration class="hero__town" />
  </section>

  <section class="lookup" aria-label="National directory">
    <PlaceFinder compact />
    <p>
      Check coverage or request tracking across all 50 states and DC.
      <NuxtLink to="/find">Browse by state</NuxtLink>
    </p>
  </section>

  <ul class="tasks">
    <li>
      <h2>
        <NuxtLink to="/find?show=bodies" class="task__link"
          >Browse public bodies</NuxtLink
        >
      </h2>
      <p>
        Find meetings by council, board or commission. See which dates have
        agendas, minutes and recordings.
      </p>
      <NuxtLink to="/find?show=places">Browse by place</NuxtLink>
    </li>
    <li>
      <h2>
        <NuxtLink to="/search" class="task__link">Search the records</NuxtLink>
      </h2>
      <p>
        Look up a topic or name in agendas, minutes and transcripts. Jump
        straight to the matching passage.
      </p>
      <div class="examples">
        Try
        <NuxtLink
          v-for="q in examples"
          :key="q"
          :to="{ path: '/search', query: { q } }"
          >{{ q }}</NuxtLink
        >
      </div>
    </li>
  </ul>

  <NearYou />
</template>

<style scoped>
.hero {
  display: grid;
  grid-template-columns: 1.8fr 1fr;
  gap: var(--space-4);
  align-items: center;
  padding-top: var(--space-4);
}

.hero__town {
  width: 100%;
  align-self: end;
  margin-bottom: -1.5%;
}

.hero__name {
  margin-bottom: var(--space-2);
  font-size: var(--text-xs);
  font-weight: var(--weight-heading);
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.hero h1 {
  margin: 0 0 var(--space-2);
  font-size: clamp(2.25rem, 4.8vw, 3.65rem);
  letter-spacing: -0.045em;
  line-height: 1.06;
}

.hero__lede {
  margin: 0 0 var(--space-4);
  max-width: 52ch;
  color: var(--color-ink-muted);
  font-size: clamp(1rem, 1.6vw, 1.125rem);
  line-height: 1.55;
}

.lookup {
  padding: clamp(1rem, 3.2vw, 2rem);
  border-top: 3px solid var(--color-ink);
  border-radius: 0 0 var(--radius-lg) var(--radius-lg);
  background: var(--color-paper-muted);
}

.lookup form {
  margin-bottom: var(--space-2);
}

.lookup p {
  margin: 0;
  max-width: none;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.tasks {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-5);
  margin: var(--space-6) 0 0;
  padding: 0;
  max-width: none;
  list-style: none;
}

.tasks li {
  margin: 0;
  padding-top: var(--space-3);
  border-top: var(--border-strong);
  font-size: var(--text-sm);
}

.tasks h2 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-xl);
}

.task__link::after {
  content: " →";
  display: inline-block;
  margin-left: var(--space-1);
}

.tasks p {
  margin-bottom: var(--space-2);
  max-width: 48ch;
  font-size: var(--text-base);
  color: var(--color-ink-muted);
}

.examples {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
}

@media (max-width: 46rem) {
  .tasks,
  .hero {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
  }

  .hero {
    padding-top: var(--space-1);
    position: relative;
  }

  .hero__name {
    margin-bottom: var(--space-1);
  }

  .hero__town {
    display: none;
  }

  .hero__lede {
    margin-bottom: var(--space-3);
  }

  .tasks {
    margin-top: var(--space-4);
  }
}
</style>
