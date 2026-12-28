<script setup lang="ts">
import type { NuxtError } from "#app";

/**
 * Every page that can't be shown, in place of Nuxt's own. It replaces
 * `app.vue`, so it sets up the head and layout itself, and it loads nothing:
 * an error here would leave visitors with Nuxt's plain fallback.
 */
const props = defineProps<{ error: NuxtError }>();

useSiteHead();
const route = useRoute();
const text = computed(() => pageErrorText(props.error));
useHead({
  title: () => text.value.heading,
  meta: [{ name: "robots", content: "noindex" }],
});

// A page that loads with an error is read from the top. After following a link
// inside the site nothing would be read, so move there and say what happened.
const inApp = import.meta.client && !useNuxtApp().isHydrating;
const announcement = ref("");
onMounted(async () => {
  if (!inApp) return;
  document.querySelector<HTMLElement>("#main-content")?.focus();
  await nextTick();
  announcement.value = text.value.heading;
});
</script>

<template>
  <!-- Named, because route rules would pick the admin layout under /admin. -->
  <NuxtLayout name="default">
    <PageHeading :title="text.heading">
      <p v-if="text.kind === 'missing'">
        The link may be wrong, or the page may have moved.
      </p>
      <p v-else-if="text.kind === 'ours'">
        The problem may be temporary, and it isn’t anything you did.
      </p>
      <p v-else>You may not have access to it, or the link may be wrong.</p>
    </PageHeading>

    <template v-if="text.kind === 'missing'">
      <h2>Find a place or public body</h2>
      <PlaceFinder compact />
      <p>
        You can also <NuxtLink to="/search">search the records</NuxtLink> or
        <NuxtLink to="/">go to the home page</NuxtLink>.
      </p>
    </template>
    <p v-else class="error-actions">
      <!-- A plain link, so it loads the page again from the start. -->
      <a v-if="text.kind === 'ours'" :href="route.fullPath" class="button"
        >Try again</a
      >
      <NuxtLink to="/">Go to the home page</NuxtLink>
    </p>
    <p class="visually-hidden" role="status">{{ announcement }}</p>
  </NuxtLayout>
</template>

<style scoped>
.error-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}
</style>
