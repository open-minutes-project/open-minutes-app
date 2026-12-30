<template>
  <footer class="site-footer">
    <div class="site-footer__inner">
      <h2 class="visually-hidden">About this site</h2>
      <nav class="site-footer__links" aria-label="Footer">
        <NuxtLink to="/find">Find</NuxtLink>
        <NuxtLink to="/search">Search</NuxtLink>
        <NuxtLink to="/api-docs">Public API documentation</NuxtLink>
        <NuxtLink to="/privacy">Privacy</NuxtLink>
        <a
          href="https://github.com/open-minutes-project/open-minutes-app"
          rel="external noopener"
          >Source code</a
        >
      </nav>
      <p>
        Meeting data on this site is available under the
        <a href="https://creativecommons.org/licenses/by/4.0/" rel="license"
          >Creative Commons Attribution 4.0 (CC-BY)</a
        >
        license.
      </p>
      <p>
        Agendas, agenda packets, minutes, recordings and other official records
        belong to the public bodies that publish them. They are linked to their
        original source, not relicensed.
      </p>
      <ThemeSwitcher />
    </div>
  </footer>
</template>

<style scoped>
.site-footer {
  flex-shrink: 0;
  border-top: 1px solid var(--color-border);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.site-footer__inner {
  max-width: var(--page-width);
  margin-inline: auto;
  padding: var(--space-3) var(--page-gutter) var(--space-5);
}

.site-footer__links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  margin-bottom: var(--space-2);
}

.site-footer__inner > :last-child {
  margin-bottom: 0;
}
</style>
