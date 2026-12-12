<script setup lang="ts">
const props = defineProps<{
  /** URL of the document on the publisher's site. */
  href: string;
  /** What the document is, such as "Agenda" or "Approved minutes". */
  label: string;
  /** File format, such as "PDF", shown so people know before they open it. */
  format?: string;
}>();

/** Host name of the publisher, so it's clear the link leaves this site. */
const host = computed(() => {
  try {
    return new URL(props.href).hostname.replace(/^www\./u, "");
  } catch {
    return null;
  }
});

const details = computed(() =>
  [props.format, host.value].filter(Boolean).join(", "),
);
</script>

<template>
  <!-- Same tab on purpose (GOV.UK and USWDS guidance): people choose. -->
  <a :href="href" class="external-doc" rel="external noopener"
    >{{ label
    }}<span v-if="details" class="external-doc__details"> ({{ details }})</span
    ><svg
      class="external-doc__icon"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 16 16"
      width="16"
      height="16"
    >
      <path
        d="M9 2h5v5M14 2 7 9M12 9.5V14H2V4h4.5"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
      /></svg
  ></a>
</template>

<style scoped>
.external-doc__details {
  font-weight: 400;
}

.external-doc__icon {
  width: 0.75em;
  height: 0.75em;
  margin-left: 0.25em;
  vertical-align: baseline;
}
</style>
