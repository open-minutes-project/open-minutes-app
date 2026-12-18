<template>
  <SkipLink target="main-content" />
  <SiteHeader />
  <div class="page-width admin-shell">
    <AdminNav class="admin-shell__nav" />
    <main
      id="main-content"
      class="admin-shell__main"
      tabindex="-1"
      data-testid="admin-main"
    >
      <slot />
    </main>
  </div>
  <SiteFooter />
</template>

<style scoped>
/* The admin console: a rail of sections beside the page (issue #144). */
.admin-shell {
  display: grid;
  flex: 1 0 auto;
  grid-template-columns: 12rem minmax(0, 1fr);
  gap: var(--space-6);
  align-items: start;
  padding-block: var(--space-4) var(--space-8);
}

.admin-shell__nav {
  position: sticky;
  top: var(--space-3);
}

/* Phones and narrow windows: the menu sits above the page. */
@media (max-width: 56rem) {
  .admin-shell {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
  }

  .admin-shell__nav {
    position: static;
  }
}

@media (max-width: 40rem) {
  .admin-shell {
    padding-block: var(--space-3) var(--space-6);
  }
}

/* Focus lands here from the skip link; no ring around the whole page. */
.admin-shell__main:focus {
  outline: none;
  box-shadow: none;
}
</style>
