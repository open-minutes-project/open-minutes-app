<script setup lang="ts">
const { data: site } = await useFetch("/api/site");
const siteName = computed(() => site.value?.name ?? "Open Minutes Project");
</script>

<template>
  <header class="site-header">
    <NuxtLink to="/" class="site-header__name">
      <svg
        class="site-header__mark"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <rect width="24" height="24" rx="5" fill="currentColor" />
        <path
          d="M7 8h10M7 12h10M7 16h6"
          stroke="var(--color-top-bar)"
          stroke-width="2"
          stroke-linecap="round"
        />
      </svg>
      {{ siteName }}
    </NuxtLink>
    <p class="site-header__tagline">
      Agendas, minutes and recordings from local public bodies
    </p>
  </header>
</template>

<style scoped>
/* Slim dark top bar, as in a product dashboard. */
.site-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--space-3);
  row-gap: 0.25rem;
  min-height: var(--top-bar-height);
  padding: var(--space-1) var(--page-gutter);
  background: var(--color-top-bar);
  color: #fff;
}

.site-header__name,
.site-header__name:visited {
  display: inline-flex;
  gap: 0.625rem;
  align-items: center;
  color: #fff;
  font-size: var(--text-base);
  font-weight: 700;
  text-decoration: none;
}

.site-header__mark {
  width: 1.5rem;
  height: 1.5rem;
  color: #fff;
}

.site-header__name:hover {
  color: #fff;
  text-decoration: underline;
  text-decoration-thickness: 2px;
}

/* The shared focus style restores dark text on the yellow fill. */
.site-header__name:focus-visible {
  color: var(--color-focus-text);
}

.site-header__name:focus-visible .site-header__mark {
  color: var(--color-focus-text);
}

.site-header__tagline {
  margin: 0;
  color: var(--color-top-bar-muted);
  font-size: var(--text-sm);
}

@media (max-width: 40rem) {
  .site-header__tagline {
    font-size: var(--text-xs);
  }
}
</style>
