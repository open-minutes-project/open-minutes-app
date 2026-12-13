<script setup lang="ts">
const [{ data: admin }, { data: storage }, { data: email }] = await Promise.all(
  [
    useFetch("/api/admin/me"),
    useFetch("/api/admin/storage"),
    useFetch("/api/admin/email"),
  ],
);

useHead({
  title: "Admin",
  meta: [{ name: "robots", content: "noindex" }],
});

/**
 * Formats a byte count for people.
 * @param bytes The count.
 * @returns Such as "12.3 MB".
 */
function size(bytes: number): string {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/** Ends the session and returns to the public site. */
async function signOut(): Promise<void> {
  // Better Auth requires a JSON body, even an empty one.
  await $fetch("/api/auth/sign-out", { method: "POST", body: {} });
  await navigateTo("/");
}
</script>

<template>
  <PageHeading title="Admin">
    <p data-testid="signed-in-as">Signed in as {{ admin?.email }}.</p>
  </PageHeading>
  <StatusNotice
    v-if="admin && !admin.twoFactorEnabled"
    title="Turn on a second factor"
  >
    <p>
      Your account signs in with a password alone.
      <NuxtLink to="/admin/security">Set up an authenticator app</NuxtLink>
      before adding another admin.
    </p>
  </StatusNotice>
  <p>
    <NuxtLink to="/admin/governments/new" class="button">
      Add a government
    </NuxtLink>
  </p>
  <ul>
    <li>
      <NuxtLink to="/admin/sources">Sources</NuxtLink>: each source's health,
      import runs and settings.
    </li>
    <li>
      <NuxtLink to="/admin/plugins">Plugins</NuxtLink>: the code that reads each
      meeting platform, and an editor to write and test new code.
    </li>
    <li>
      <NuxtLink to="/admin/people">People</NuxtLink>: who has signed in,
      requests to contribute, roles and suspensions.
    </li>
    <li>
      <NuxtLink to="/review">Review</NuxtLink>: contributors' suggestions and
      readers' problem reports.
    </li>
    <li>
      <NuxtLink to="/admin/press">Press coverage</NuxtLink>: news articles
      linked to meetings, agenda items, bodies and people.
    </li>
  </ul>

  <template v-if="storage">
    <h2>Saved document copies</h2>
    <DetailList
      data-testid="storage"
      :items="[
        {
          label: 'Stored',
          value: `${storage.documents} documents, ${size(storage.bytes)}`,
        },
        {
          label: 'Added in the last 30 days',
          value: `${storage.recent.documents} documents, ${size(storage.recent.bytes)}`,
        },
      ]"
    />
    <p class="text-muted">
      The budget expects about 4 GB a year of new copies. R2 storage is free up
      to 10 GB.
    </p>
  </template>

  <p><NuxtLink to="/admin/links">Broken links</NuxtLink></p>
  <p><NuxtLink to="/admin/recordings">Recording channels</NuxtLink></p>
  <p><NuxtLink to="/admin/backfill">Recordings backfill</NuxtLink></p>

  <template v-if="email">
    <h2>Email</h2>
    <DetailList
      data-testid="email"
      :items="[
        {
          label: 'Sent this month',
          value: `${email.month.total} of ${email.included} included (${email.month.sent.notice} notices, ${email.month.sent.confirmation} confirmations, ${email.month.sent.alert} alerts, ${email.month.sent['sign-in']} sign-in links, ${email.month.sent.decision} decisions)`,
        },
        { label: 'Failed this month', value: String(email.month.failed) },
        {
          label: 'Subscriptions',
          value: `${email.subscriptions.confirmed} confirmed, ${email.subscriptions.pending} awaiting confirmation`,
        },
      ]"
    />
    <p class="text-muted">
      Past the included emails, Cloudflare charges $0.35 per 1,000.
    </p>
  </template>

  <button type="button" class="button" @click="signOut">Sign out</button>
</template>
