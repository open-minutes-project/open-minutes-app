<script setup lang="ts">
const { data: admin } = await useFetch("/api/admin/me");

useHead({
  title: "Admin",
  meta: [{ name: "robots", content: "noindex" }],
});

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
  </ul>
  <button type="button" class="button" @click="signOut">Sign out</button>
</template>
