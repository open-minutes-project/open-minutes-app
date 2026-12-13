<template>
  <SkipLink target="main-content" />
  <div class="app-shell">
    <div class="app-shell__side">
      <SiteHeader />
      <SiteNav />
    </div>
    <div class="app-shell__content">
      <main id="main-content" class="sheet" tabindex="-1">
        <slot />
      </main>
      <SiteFooter />
    </div>
  </div>
</template>

<style scoped>
/*
 * Paper on a desk: the page's content sits on one white sheet with a thin
 * border, on an off-white background shared by the site name, the sidebar
 * and the footer. No top bar.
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
  padding-inline: var(--sheet-inset);
}

.sheet {
  flex: 1 0 auto;
  width: 100%;
  max-width: var(--page-width);
  padding: var(--space-4) var(--sheet-padding) var(--space-6);
  border: 1px solid var(--color-sheet-edge);
  border-radius: var(--radius-lg);
  background: var(--color-paper);
}

/* Focus lands here from the skip link; no ring around the whole page. */
.sheet:focus {
  outline: none;
  box-shadow: none;
}

@media (min-width: 64rem) {
  .app-shell {
    display: grid;
    grid-template-columns: var(--sidebar-width) minmax(0, 1fr);
  }

  /* The site name and sidebar stay in view as the sheet scrolls. */
  .app-shell__side {
    position: sticky;
    top: 0;
    align-self: start;
    max-height: 100vh;
    overflow-y: auto;
  }

  .app-shell__content {
    padding: var(--space-2) var(--space-3) 0 0;
  }
}
</style>
