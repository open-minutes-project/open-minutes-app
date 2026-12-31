<script setup lang="ts">
/**
 * Adds a body to the visitor's favorites, or removes it. A form, so it works
 * without JavaScript. Signed out, it looks the same and leads to signing in.
 */
const props = defineProps<{
  bodyId: string;
  /** The body's page, to come back to. */
  path: string;
}>();

const { viewer, can } = useViewer();
const { data: ids } = await useFavorites("/api/favorites/ids");
const added = computed(() => ids.value?.includes(props.bodyId) ?? false);
</script>

<template>
  <NuxtLink
    v-if="viewer.role === 'public'"
    :to="{ path: '/sign-in', query: { next: path } }"
    class="button button--secondary"
    rel="nofollow"
  >
    <FavoriteStar />Add to favorites
  </NuxtLink>
  <form
    v-else-if="can('favorites:manage')"
    action="/favorites/change"
    method="post"
    class="favorite-form"
  >
    <input type="hidden" name="body" :value="bodyId" />
    <input type="hidden" name="favorite" :value="added ? '0' : '1'" />
    <button type="submit" class="button button--secondary">
      <FavoriteStar :filled="added" />
      <span v-if="added"
        >Favorite<span class="visually-hidden"> (press to remove)</span></span
      >
      <template v-else>Add to favorites</template>
    </button>
  </form>
</template>

<style scoped>
.favorite-form {
  margin: 0;
}
</style>
