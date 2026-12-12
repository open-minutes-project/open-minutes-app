<template>
  <footer class="site-footer">
    <div class="page-width site-footer__inner">
      <h2 class="visually-hidden">About this site</h2>
      <p>
        Meeting data on this site is available under the
        <a href="https://creativecommons.org/licenses/by/4.0/" rel="license"
          >Creative Commons Attribution 4.0 (CC-BY)</a
        >
        license.
      </p>
      <p>
        Agendas, packets, minutes, recordings and other government documents
        belong to the public bodies that publish them. They are linked to their
        original source, not relicensed.
      </p>
      <p>
        <a href="https://github.com/htunnicliff/public-meetings-app"
          >Source code on GitHub</a
        >
      </p>
    </div>
  </footer>
</template>

<style scoped>
.site-footer {
  flex-shrink: 0;
  background: var(--color-paper-muted);
  border-top: 1px solid var(--color-rule);
  font-size: var(--text-sm);
}

.site-footer__inner {
  padding-block: var(--space-4);
}

.site-footer__inner p:last-child {
  margin-bottom: 0;
}
</style>
