<script setup lang="ts">
const route = useRoute();
const token = computed(() => String(route.query.token ?? ""));
const done = computed(() => route.query.done === "1");

const { data: link } = await useFetch("/api/subscriptions", {
  query: { token },
  immediate: !done.value,
});

const { data: body } = await useFetch(
  () => `/api/bodies/${String(route.query.body ?? "")}`,
  { immediate: done.value && Boolean(route.query.body) },
);

/** The body followed, from the link or, once done, from the page address. */
const bodyName = computed(() => {
  if (link.value) {
    return bodyWithPlace(link.value.body.name, link.value.body.place);
  }
  return body.value
    ? bodyWithPlace(body.value.name, body.value.jurisdiction.name)
    : "";
});

useHead({
  title: () => (done.value ? "You're unsubscribed" : "Unsubscribe"),
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <template v-if="done">
    <PageHeading title="You're unsubscribed" />
    <p>
      Your address has been deleted, and you won't get any more email<template
        v-if="body"
      >
        about {{ bodyName }}</template
      >.
    </p>
    <p v-if="body && emailSignUpsOpen">
      Changed your mind?
      <NuxtLink :to="`${body.path}#email-updates`">Subscribe again</NuxtLink>.
    </p>
  </template>
  <template v-else-if="link">
    <PageHeading :title="`Unsubscribe from ${bodyName}`" />
    <form
      :action="`/subscriptions/unsubscribe?token=${encodeURIComponent(token)}`"
      method="post"
    >
      <button type="submit" class="button">Unsubscribe</button>
    </form>
  </template>
  <template v-else>
    <PageHeading title="This link doesn't work" />
    <p>You may already be unsubscribed.</p>
  </template>
</template>
