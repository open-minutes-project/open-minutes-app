<script setup lang="ts">
/** Confirms a suggestion, edit or report after its form redirects back. */
const route = useRoute();

const notices: Record<string, { title: string; text?: string }> = {
  proposed: {
    title: "Thanks. Your suggestion was sent for review",
    text: "An admin will check it. You can follow it from your account page.",
  },
  edited: { title: "Saved. The change is live" },
  unchanged: { title: "Nothing was changed: the values were the same" },
  reported: {
    title: "Thanks. Your report was sent",
    text: "An admin reads every report. You can follow it from your account page.",
  },
};

const notice = computed(() =>
  typeof route.query.changed === "string"
    ? notices[route.query.changed]
    : undefined,
);
</script>

<template>
  <StatusNotice v-if="notice" :title="notice.title">
    <p v-if="notice.text">{{ notice.text }}</p>
  </StatusNotice>
</template>
