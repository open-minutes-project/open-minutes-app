<script setup lang="ts">
const route = useRoute();
const bodyId = computed(() => String(route.query.body ?? ""));

const { data: body } = await useFetch(() => `/api/bodies/${bodyId.value}`);

if (!body.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Page not found",
    fatal: true,
  });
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
      :body-id="body.id"
      :body-name="bodyName"
      :invalid="route.query.error === 'email'"
    />
  </template>
</template>
