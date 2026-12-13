<script setup lang="ts">
const route = useRoute();
const bodyId = computed(() => String(route.query.body ?? ""));

const { data: body } = await useFetch(() => `/api/bodies/${bodyId.value}`);

if (!body.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Body not found",
    fatal: true,
  });
}

useHead({
  title: () => `Email updates for ${body.value?.name}`,
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <template v-if="body">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: body.name, to: body.path },
        { label: 'Email updates' },
      ]"
    />
    <PageHeading :title="`Email updates for ${body.name}`" />
    <SubscribeForm
      :body-id="body.id"
      :body-name="body.name"
      :invalid="route.query.error === 'email'"
    />
  </template>
</template>
