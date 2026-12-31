<script setup lang="ts">
/**
 * The next meetings of the visitor's favorite bodies, for the home page.
 * Nothing at all for anyone without favorites.
 */
const { data } = await useFavorites("/api/favorites/upcoming");
</script>

<template>
  <section
    v-if="data?.total"
    class="your-favorites"
    aria-labelledby="your-favorites"
  >
    <h2 id="your-favorites">Your favorites</h2>
    <MeetingEntries
      v-if="data.meetings.length"
      :meetings="data.meetings"
      show-place
    />
    <p v-else>None of your favorites has a meeting listed yet.</p>
    <p class="your-favorites__links">
      <NuxtLink to="/favorites/new">See what's new</NuxtLink>
      <NuxtLink to="/favorites">See all your favorites</NuxtLink>
    </p>
  </section>
</template>

<style scoped>
.your-favorites {
  margin-bottom: var(--space-5);
}

.your-favorites h2 {
  margin: 0 0 var(--space-1);
}

.your-favorites p {
  margin: var(--space-1) 0 0;
}

.your-favorites .your-favorites__links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
}
</style>
