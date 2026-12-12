<script setup lang="ts">
const { data: site } = await useFetch("/api/site");
const siteName = computed(() => site.value?.name ?? "Open Minutes Project");
</script>

<template>
  <header class="site-header">
    <div class="page-width site-header__inner">
      <NuxtLink to="/" class="site-header__name">{{ siteName }}</NuxtLink>
      <p class="site-header__tagline">
        Agendas, minutes and recordings from local public bodies
      </p>
      <nav class="site-header__nav" aria-label="Site">
        <NuxtLink to="/search" class="site-header__link">Search</NuxtLink>
      </nav>
    </div>
  </header>
</template>

<style scoped>
.site-header {
  background: var(--color-brand);
  color: #fff;
  border-bottom: var(--space-1) solid var(--color-brand-accent);
}

.site-header__inner {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: var(--space-3);
  row-gap: var(--space-1);
  padding-block: var(--space-2);
}

.site-header__name,
.site-header__name:visited {
  color: #fff;
  font-size: var(--text-lg);
  font-weight: 700;
  text-decoration: none;
}

.site-header__name:hover {
  color: #fff;
  text-decoration: underline;
  text-decoration-thickness: 3px;
}

/* The shared focus style restores dark text on the yellow fill. */
.site-header__name:focus-visible {
  color: var(--color-focus-text);
}

.site-header__nav {
  margin-inline-start: auto;
}

.site-header__link,
.site-header__link:visited,
.site-header__link:hover {
  color: #fff;
  font-weight: 700;
}

.site-header__link:hover {
  text-decoration-thickness: 3px;
}

.site-header__link:focus-visible {
  color: var(--color-focus-text);
}

.site-header__tagline {
  margin: 0;
  color: #dfe1e2; /* 10.4:1 on the brand band */
  font-size: var(--text-sm);
}
</style>
