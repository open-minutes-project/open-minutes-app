<script setup lang="ts">
const route = useRoute();
const bodyId = computed(() => String(route.query.body ?? ""));

const { data: body, error: failed } = await useFetch(
  () => `/api/bodies/${bodyId.value}`,
);

if (!body.value) {
  throw createError(pageError(failed.value));
}

const bodyName = computed(() =>
  body.value
    ? bodyWithPlace(body.value.name, body.value.jurisdiction.name)
    : "",
);

useHead({
  title: () => `Email updates for ${bodyName.value}`,
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <template v-if="body">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: bodyName, to: body.path },
        { label: 'Email updates' },
      ]"
    />
    <PageHeading :title="`Email updates for ${bodyName}`" />
    <SubscribeForm
      v-if="emailSignUpsOpen"
      :body-id="body.id"
      :body-name="bodyName"
      :invalid="route.query.error === 'email'"
    />
    <p v-else>
      Email updates aren't open for sign-up right now. You can still follow its
      meetings by calendar or RSS from
      <NuxtLink :to="body.path">its page</NuxtLink>.
    </p>
  </template>
</template>
