<script setup lang="ts">
// Transcripts are shown on the meeting page itself; old links land there.
const route = useRoute();

const { data } = await useFetch(() => `/api/meetings/${route.params.id}`);

if (!data.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Meeting not found",
    fatal: true,
  });
}

await navigateTo(`${data.value.path}#transcript`, {
  redirectCode: 301,
  replace: true,
});
</script>

<template>
  <div />
</template>
