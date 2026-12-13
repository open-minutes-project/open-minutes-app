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
          stroke="#fff"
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
/* A quiet masthead on the page background: the name, then what it's for. */
.site-header {
  padding: var(--space-2) var(--sheet-inset) 0;
}

.site-header__name,
.site-header__name:visited {
  display: inline-flex;
  gap: 0.625rem;
  align-items: center;
  color: var(--color-ink);
  font-size: var(--text-base);
  font-weight: 700;
  line-height: 1.3;
  text-decoration: none;
}

.site-header__mark {
  flex: none;
  width: 1.5rem;
  height: 1.5rem;
  color: var(--color-brand);
}

.site-header__name:hover {
  color: var(--color-ink);
  text-decoration: underline;
  text-decoration-thickness: 2px;
}

.site-header__name:focus-visible .site-header__mark {
  color: var(--color-focus-text);
}

.site-header__tagline {
  margin: 0.25rem 0 0;
  color: var(--color-ink-muted);
  font-size: var(--text-xs);
  line-height: 1.4;
}

@media (min-width: 64rem) {
  .site-header {
    padding: var(--space-3) var(--space-2) 0 calc(var(--space-2) + 0.75rem);
  }
}
</style>
