<script setup lang="ts">
import { Icon } from "@iconify/vue/offline";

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
  /** Hides the site when the list around it names it. It's still read out. */
  siteNamed?: boolean;
  /** What the document belongs to, only read out, such as an agenda item. */
  about?: string;
}>();

const kind = computed(() => props.kind ?? "link");

/** Host name of the publisher, so it's clear the link leaves this site. */
const host = computed(() => linkSite(props.href));

const details = computed(() =>
  [props.format, host.value].filter(Boolean).join(", "),
);
</script>

<template>
  <!-- Same tab on purpose (GOV.UK and USWDS guidance): people choose. -->
  <a :href="href" class="external-doc" rel="external noopener"
    ><Icon
      :icon="recordLinkIcons[kind]"
      class="external-doc__icon"
      :data-kind="kind"
      aria-hidden="true"
      focusable="false"
    />{{ label
    }}<span v-if="about" class="visually-hidden"> for {{ about }}</span
    ><template v-if="siteNamed && host"
      ><!-- The site is hidden but read out, in one piece with the format. -->
      <span v-if="format" class="external-doc__details" aria-hidden="true">
        ({{ format }})</span
      ><span class="visually-hidden"> ({{ details }})</span></template
    ><span v-else-if="details" class="external-doc__details">
      (<BreakableText :text="details" />)</span
    ></a
  >
</template>

<style scoped>
/* A long site name wraps, even where the link is a flex item. */
.external-doc {
  min-width: 0;
  overflow-wrap: anywhere;
}

.external-doc__details {
  font-weight: 400;
}

.external-doc__icon {
  width: 1em;
  height: 1em;
  margin-inline-end: 0.25em;
  vertical-align: -0.125em;
}
</style>
