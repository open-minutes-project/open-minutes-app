<script setup lang="ts">
const { data: site } = await useFetch("/api/site");
const siteName = computed(() => site.value?.name ?? "Public Meetings");
</script>

<template>
  <header class="site-header">
    <div class="page-width site-header__inner">
      <NuxtLink to="/" class="site-header__name">{{ siteName }}</NuxtLink>
      <p class="site-header__tagline">
        Agendas, minutes and recordings from local public bodies
      </p>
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

.site-header__tagline {
  margin: 0;
  color: #dfe1e2; /* 10.4:1 on the brand band */
  font-size: var(--text-sm);
}
</style>
