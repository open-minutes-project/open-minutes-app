<script setup lang="ts">
import { Icon } from "@iconify/vue";

import type { RecordLinkKind } from "~/utils/labels";
import { recordLinkIcons } from "~/utils/record-link-icons";

const props = defineProps<{
  /** URL of the document on the publisher's site. */
  href: string;
  /** What the document is, such as "Agenda" or "Approved minutes". */
  label: string;
  /** File format, such as "PDF", shown so people know before they open it. */
  format?: string;
  /** The target kind, when the caller knows it from record metadata. */
  kind?: RecordLinkKind;
}>();

const kind = computed(() => props.kind ?? "link");
const icon = computed(() => recordLinkIcons[kind.value]);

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
    ><Icon
      :icon="icon"
      :ssr="true"
      :class="['external-doc__icon', `external-doc__icon--${kind}`]"
      aria-hidden="true"
      focusable="false"
    />{{ label
    }}<span v-if="details" class="external-doc__details">
      ({{ details }})</span
    ></a
  >
</template>

<style scoped>
.external-doc__details {
  font-weight: 400;
}

.external-doc__icon {
  width: 1em;
  height: 1em;
  margin-right: 0.25em;
  vertical-align: -0.125em;
}
</style>
