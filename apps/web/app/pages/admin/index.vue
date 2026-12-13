<script setup lang="ts">
const [{ data: admin }, { data: storage }] = await Promise.all([
  useFetch("/api/admin/me"),
  useFetch("/api/admin/storage"),
]);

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
  <ul>
    <li>
      <NuxtLink to="/admin/sources">Sources</NuxtLink>: each source's health,
      import runs and settings.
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

  <button type="button" class="button" @click="signOut">Sign out</button>
</template>
