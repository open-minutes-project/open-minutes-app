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

  <h2 id="accounts">If you have an account</h2>
  <p>For each account we store:</p>
  <ul>
    <li>a random ID and a random name;</li>
    <li>when it was created and last changed, and its role on the site;</li>
    <li>
      its email address, but only if you signed up with one and haven't removed
      it;
    </li>
    <li>
      for each passkey, its public key, name, type and when you added it. Your
      fingerprint, face and screen lock never leave your device;
    </li>
    <li>
      a one-way hash of your recovery code, and when you made and saved it. We
      can't read the code itself;
    </li>
    <li>your sign-ins: when each began and when it ends;</li>
    <li>the searches you save, but not when you saved them;</li>
    <li>
      the public bodies you add to your favorites, but not when you added them;
    </li>
    <li>
      for each device where you turn on notifications, an address and two keys
      that reach that browser, the date you added it, and how many notifications
      it last got in a day;
    </li>
    <li>
      the meetings and transcript moments you save, but not when you saved them;
    </li>
    <li>
      what you send us, such as reports, suggestions, requests to contribute and
      your email choices.
    </li>
  </ul>
  <p>
    Your favorites, saved items and saved searches are stored with your account.
    The site shows them only to you, but the people who run it could technically
    read them in its database. To stop abuse, we count how often an account
    changes each list, not what changed, and delete that count within about a
    day.
  </p>
  <p>
    Notifications travel through your browser's maker, such as Apple, Google,
    Microsoft or Mozilla. It can see when one arrives, but not what it says. A
    device's address is deleted when you turn notifications off, sign out on
    that device or sign out everywhere, and when you make a new recovery code.
    While they're on, a cookie remembers which device this is.
  </p>
  <p>
    So that "What's new" can mark what you haven't seen, your browser remembers
    when you last opened that page. It never sends that to us.
  </p>
  <p>
    We don't store an IP address or browser with your sign-ins. The site's
    admins are the exception, to protect their access. To stop abuse, we count
    sign-in attempts by IP address and delete those counts within a day.
    Cloudflare's logs still include IP addresses for a few days.
  </p>
  <p>
    A cookie keeps you signed in. The sign-in pages may use Cloudflare Turnstile
    to check that you're not a bot, which loads a script from Cloudflare.
  </p>
  <p>
    Admins review the suggestions and reports you send, and can see which
    account sent them. Public pages say that a reader or a contributor made a
    correction, but never who.
  </p>
  <p>
    You can download all of this, or delete your account, from
    <NuxtLink to="/account">your account page</NuxtLink>. Deleting it happens at
    once. Published corrections stay, along with the notes written for them,
    without anything that says whose they were. We keep the deleted account's
    random ID, so that restoring a backup can't bring the account back. Database
    backups keep deleted data for up to 30 days.
  </p>
</template>
