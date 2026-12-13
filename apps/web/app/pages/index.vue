<script setup lang="ts">
const { data: site } = await useFetch("/api/site");

useHead({ title: () => site.value?.name ?? "Open Minutes Project" });

const tasks = [
  {
    to: "/jurisdictions",
    title: "Browse jurisdictions and public bodies",
    text: "Cities, counties and districts, the boards that govern them, and every meeting found for each.",
  },
  {
    to: "/search",
    title: "Search meetings, agenda items and documents",
    text: "Find a topic, a place or a name across agendas, minutes and transcripts.",
  },
];
</script>

<template>
  <PageHeading :title="site?.name ?? 'Open Minutes Project'">
    <p>
      Agendas, packets, minutes and recordings from local public bodies,
      gathered in one place.
    </p>
  </PageHeading>
  <ul class="tasks">
    <li v-for="task in tasks" :key="task.to" class="card task">
      <h2 class="task__title">
        <NuxtLink :to="task.to" class="task__link">{{ task.title }}</NuxtLink>
      </h2>
      <p class="task__text">{{ task.text }}</p>
    </li>
  </ul>
  <p v-if="site?.name" data-testid="db-status" class="text-muted status">
    Connected to the database.
  </p>
  <p v-else data-testid="db-status" class="text-muted status">
    The database has no site name yet.
  </p>
</template>

<style scoped>
.tasks {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: var(--space-3);
  max-width: none;
  margin-bottom: var(--space-4);
  padding: 0;
  list-style: none;
}

.task {
  position: relative;
  margin: 0;
}

/* The whole card is clickable; the link text stays the accessible name. */
.task:hover {
  border-color: var(--color-brand);
}

.task__title {
  margin: 0 0 var(--space-1);
  font-size: var(--text-lg);
}

.task__link::after {
  content: "";
  position: absolute;
  inset: 0;
}

.task__text {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.status {
  font-size: var(--text-sm);
}
</style>
