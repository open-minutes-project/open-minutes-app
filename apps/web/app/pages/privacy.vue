<script setup lang="ts">
useHead({ title: "Privacy" });
const description =
  "What the Open Minutes Project stores about visitors, and what other sites learn when you play a recording.";
useSeoMeta({ description, ogDescription: description });
</script>

<template>
  <AppBreadcrumbs :items="[{ label: 'Home', to: '/' }, { label: 'Privacy' }]" />
  <PageHeading title="Privacy">
    <p>
      You can read everything here without an account. This page says what the
      site stores, and when your browser contacts someone else.
    </p>
  </PageHeading>

  <h2 id="visiting">When you visit</h2>
  <p>
    The site has no advertising. Cloudflare hosts it, so Cloudflare handles
    every request, including your IP address, and keeps logs we use to fix
    problems.
  </p>
  <p>
    Pages load a small script from Cloudflare Web Analytics, which counts visits
    and measures how fast pages load. Cloudflare
    <a href="https://www.cloudflare.com/web-analytics/" rel="external noopener"
      >says it doesn't use cookies or fingerprint people</a
    >.
  </p>
  <p>
    The home page shows meetings near you. It uses Cloudflare's estimate of your
    location from your IP address, and we don't store that estimate. If you pick
    a place yourself, a cookie remembers it for a year. Another cookie remembers
    the light or dark theme if you choose one.
  </p>

  <h2 id="recordings">When you play a recording</h2>
  <p>
    Recordings play from the site that published them. Nothing loads from that
    site until you choose to play. After that, it can see your IP address, your
    browser's details, that you came from this site, and what you play.
  </p>
  <ul>
    <li>
      <strong>YouTube</strong> videos use YouTube's own player, in its
      privacy-enhanced mode. YouTube may still store information in your
      browser. Playing one is covered by
      <a href="https://www.youtube.com/t/terms" rel="external noopener"
        >YouTube's Terms of Service</a
      >
      and
      <a href="https://policies.google.com/privacy" rel="external noopener"
        >Google's Privacy Policy</a
      >.
    </li>
    <li>
      <strong>Swagit</strong> and other recordings play as files from the
      publisher's video host.
    </li>
  </ul>
  <p>We don't record what you play.</p>

  <template v-if="emailSignUpsOpen">
    <h2 id="email">If you ask for email updates</h2>
    <p>
      We store your email address and the public bodies you follow. We delete a
      sign-up after a week if you don't confirm it. Every update has a link to
      stop, which deletes that sign-up.
    </p>
  </template>

  <h2 id="accounts">If you sign in or suggest a change</h2>
  <p>
    We store your email address, and each sign-in's IP address and browser. A
    cookie keeps you signed in. The sign-in page may use Cloudflare Turnstile to
    check that you're not a bot, which loads a script from Cloudflare.
  </p>
  <p>
    We keep the suggestions and reports you send, with your account, so admins
    can review them. Public pages say that a contributor made a correction, but
    never who.
  </p>
</template>
