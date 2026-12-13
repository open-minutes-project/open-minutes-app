<template>
  <SkipLink target="main-content" />
  <SiteHeader />
  <main id="main-content" class="page-width site-main" tabindex="-1">
    <slot />
  </main>
  <SiteFooter />
</template>

<style scoped>
/* One white page under the highlighter band; no sidebar to outgrow. */
.site-main {
  flex: 1 0 auto;
  padding-block: var(--space-5) var(--space-8);
}

@media (max-width: 40rem) {
  .site-main {
    padding-block: var(--space-3) var(--space-6);
  }
}

/* Focus lands here from the skip link; no ring around the whole page. */
.site-main:focus {
  outline: none;
  box-shadow: none;
}
</style>
