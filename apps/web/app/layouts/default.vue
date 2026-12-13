<template>
  <SkipLink target="main-content" />
  <SiteHeader />
  <div class="app-shell">
    <SiteNav class="app-shell__nav" />
    <div class="app-shell__content">
      <main id="main-content" class="site-main" tabindex="-1">
        <slot />
      </main>
      <SiteFooter />
    </div>
  </div>
</template>

<style scoped>
/*
 * Dashboard shell: the top bar spans the page; below it a sidebar sits beside
 * the content on wide screens and becomes a row of links on narrow ones.
 */
.app-shell {
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
}

.app-shell__content {
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  min-width: 0;
}

.site-main {
  flex: 1 0 auto;
  width: 100%;
  max-width: var(--page-width);
  padding: var(--space-4) var(--page-gutter) var(--space-8);
}

/* Focus lands here from the skip link; no ring around the whole page. */
.site-main:focus {
  outline: none;
  box-shadow: none;
}

@media (min-width: 64rem) {
  /* The sidebar's white column and edge run the full height of the page. */
  .app-shell {
    display: grid;
    grid-template-columns: var(--sidebar-width) minmax(0, 1fr);
    background: linear-gradient(
      90deg,
      var(--color-paper) var(--sidebar-width),
      var(--color-border) var(--sidebar-width) calc(var(--sidebar-width) + 1px),
      transparent calc(var(--sidebar-width) + 1px)
    );
  }
}
</style>
