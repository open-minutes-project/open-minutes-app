<script setup lang="ts">
// Transcripts are shown on the meeting page itself; old links land there.
const route = useRoute();

const { data, error: failed } = await useFetch(
  () => `/api/meetings/${route.params.id}`,
);

if (!data.value) {
  throw createError(pageError(failed.value, "Meeting not found"));
}

await navigateTo(`${data.value.path}#transcript`, {
  redirectCode: 301,
  replace: true,
});
</script>

<template>
  <div />
</template>
