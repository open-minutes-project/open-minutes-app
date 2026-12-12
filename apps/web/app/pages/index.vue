<script setup lang="ts">
const { data: site } = await useFetch("/api/site");

useHead({ title: () => site.value?.name ?? "Public Meetings" });
</script>

<template>
  <main>
    <h1>{{ site?.name ?? "Public Meetings" }}</h1>
    <p v-if="site?.name" data-testid="db-status">Connected to the database.</p>
    <p v-else data-testid="db-status">The database has no site name yet.</p>
  </main>
</template>
