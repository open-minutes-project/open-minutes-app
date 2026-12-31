<script setup lang="ts">
/**
 * Saves the search being looked at. A form, so it works without JavaScript.
 * Signed out, it looks the same and leads to signing in and back.
 */
const route = useRoute();
const cacheControl = useResponseHeader("cache-control");
// Forwards the browser's cookies when rendering on the server.
const fetchWithCookies = useRequestFetch();
const { viewer, can, loaded } = useViewer();

const { data: match } = await useAsyncData(
  "saved-search",
  async () => {
    await loaded;
    // Leaving the search page changes the route before this is gone.
    if (!can("searches:manage") || route.path !== "/search") return null;
    // The page now shows something of theirs, so nothing may keep a copy.
    cacheControl.value = "private, no-store";
    return await fetchWithCookies<{ saved: boolean }>("/api/searches/match", {
      query: route.query,
    });
  },
  { watch: [() => route.fullPath] },
);

/** The filters in use that saving leaves out, in words. */
const leftOut = computed(() => {
  const { meeting, from, to, found } = route.query;
  return [
    meeting ? "the meeting" : "",
    from || to ? "the dates" : "",
    found === "week" ? "when records were found" : "",
  ].filter(Boolean);
});
const listFormat = new Intl.ListFormat("en");
</script>

<template>
  <div
    v-if="viewer.role === 'public' || can('searches:manage')"
    class="save-search"
  >
    <NuxtLink
      v-if="viewer.role === 'public'"
      :to="{ path: '/sign-in', query: { next: route.fullPath } }"
      class="button button--secondary"
      rel="nofollow"
      >Save this search</NuxtLink
    >
    <p v-else-if="match?.saved">
      Saved. <NuxtLink to="/searches">See your saved searches</NuxtLink>
    </p>
    <form v-else action="/searches/save" method="post">
      <input type="hidden" name="search" :value="route.fullPath" />
      <button type="submit" class="button button--secondary">
        Save this search
      </button>
    </form>
    <p v-if="leftOut.length" class="save-search__note text-muted">
      {{ match?.saved ? "The saved search leaves" : "Saving leaves" }} out
      {{ listFormat.format(leftOut) }}.
    </p>
  </div>
</template>

<style scoped>
.save-search {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  align-items: center;
  margin-top: var(--space-2);
}

.save-search form,
.save-search p {
  margin: 0;
}

.save-search__note {
  font-size: var(--text-sm);
}
</style>
