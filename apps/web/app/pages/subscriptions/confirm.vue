<script setup lang="ts">
const route = useRoute();
const token = computed(() => String(route.query.token ?? ""));

const { data: link } = await useFetch("/api/subscriptions", {
  query: { token },
});

const bodyName = computed(() =>
  link.value ? bodyWithPlace(link.value.body.name, link.value.body.place) : "",
);

useHead({
  title: () => (link.value?.confirmed ? "You're subscribed" : "Confirm"),
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <template v-if="!link">
    <PageHeading title="This link doesn't work" />
    <p>
      It may be old, or you may have unsubscribed.
      <template v-if="emailSignUpsOpen">
        Sign up again from the page you subscribed on.
      </template>
    </p>
  </template>
  <template v-else-if="link.confirmed">
    <PageHeading title="You're subscribed" />
    <p>
      We'll email you about new meetings and records from
      <NuxtLink :to="link.body.path">{{ bodyName }}</NuxtLink>.
    </p>
  </template>
  <template v-else>
    <PageHeading :title="`Confirm email updates for ${bodyName}`" />
    <form action="/subscriptions/confirm" method="post">
      <input type="hidden" name="token" :value="token" />
      <button type="submit" class="button">Confirm</button>
    </form>
  </template>
</template>
