<script setup lang="ts">
const { data: site } = await useFetch("/api/site");

useHead({ title: () => site.value?.name ?? "Open Minutes Project" });
</script>

<template>
  <PageHeading :title="site?.name ?? 'Open Minutes Project'">
    <p>
      Agendas, packets, minutes and recordings from local public bodies,
      gathered in one place.
    </p>
  </PageHeading>
  <p>
    <NuxtLink to="/jurisdictions"
      >Browse jurisdictions and public bodies</NuxtLink
    >
  </p>
  <p>
    <NuxtLink to="/search"
      >Search meetings, agenda items and documents</NuxtLink
    >
  </p>
  <p v-if="site?.name" data-testid="db-status">Connected to the database.</p>
  <p v-else data-testid="db-status">The database has no site name yet.</p>
</template>
