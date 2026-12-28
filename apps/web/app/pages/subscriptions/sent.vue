<script setup lang="ts">
const route = useRoute();

const { data: body } = await useFetch(
  () => `/api/bodies/${String(route.query.body ?? "")}`,
);

const bodyName = computed(() =>
  body.value
    ? bodyWithPlace(body.value.name, body.value.jurisdiction.name)
    : "",
);

useHead({
  title: "Check your email",
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <PageHeading title="Check your email" />
  <p>
    If that address isn't already subscribed, we've sent it a link to confirm.
    Follow the link to start getting updates<template v-if="body">
      about {{ bodyName }}</template
    >. Nothing is sent until you confirm.
  </p>
  <p>No email? Check your spam folder. You can ask again in an hour.</p>
  <p v-if="body">
    <NuxtLink :to="body.path">Back to {{ bodyName }}</NuxtLink>
  </p>
</template>
